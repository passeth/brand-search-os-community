import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {matchesBrandDomain,maxMeasurementBytes,MeasurementError,parseMeasurement,type TregMeasurement} from './measurement';

export type ImportStatus='created'|'updated'|'unchanged';
export class ImportError extends Error{
 status:number;issues:string[];
 constructor(status:number,issues:string[]){super(issues.join(' '));this.name='ImportError';this.status=status;this.issues=issues;}
}

/** Reads at most the allowed size, whatever the Content-Length header claims. */
export async function readMeasurementText(request:Request){
 const tooLarge=()=>new ImportError(413,[`파일이 너무 큽니다. 최대 ${maxMeasurementBytes/1024/1024}MB까지 가져올 수 있습니다. raw 폴더의 원문이 아니라 result.json을 선택하세요.`]);
 if(Number(request.headers.get('content-length')??0)>maxMeasurementBytes)throw tooLarge();
 if(!request.body)throw new ImportError(400,['파일이 비어 있습니다.']);
 const chunks:Uint8Array[]=[];let size=0;
 const reader=request.body.getReader();
 for(;;){
  const {done,value}=await reader.read();if(done)break;
  size+=value.byteLength;if(size>maxMeasurementBytes){await reader.cancel().catch(()=>{});throw tooLarge();}
  chunks.push(value);
 }
 return Buffer.concat(chunks).toString('utf8');
}

export function readMeasurement(text:string,brandDomain:string,now=new Date()):TregMeasurement{
 let input:unknown;
 try{input=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw new ImportError(400,['JSON 파일로 읽을 수 없습니다. 측정 폴더의 result.json을 그대로 선택하세요.']);}
 let measurement:TregMeasurement;
 try{measurement=parseMeasurement(input,now);}catch(e){if(e instanceof MeasurementError)throw new ImportError(400,e.issues);throw e;}
 if(!matchesBrandDomain(measurement,brandDomain))throw new ImportError(400,[`다른 브랜드의 파일입니다. 파일의 도메인은 ${measurement.brand.domains.slice(0,3).join(', ')}인데, 선택한 브랜드의 홈페이지는 ${brandDomain}입니다. 위쪽에서 브랜드를 바꾸거나 측정 설정의 domains를 확인하세요.`]);
 return measurement;
}

// The hash covers the validated content, so spacing or key order in the file does not matter.
export const measurementHash=(m:TregMeasurement)=>createHash('sha256').update(JSON.stringify(m)).digest('hex');
// Compared field by field: the database does not keep key order, and a retry can move the start time.
const runIdentity=(m:TregMeasurement)=>JSON.stringify([m.country,m.language,m.brand.names,m.brand.domains,m.competitors,m.engines,m.questions.map(q=>[q.id,q.text])]);
const sameRun=(a:TregMeasurement,b:TregMeasurement)=>runIdentity(a)===runIdentity(b);

/** One row per run. The same file changes nothing; the later file of a resumed run replaces the earlier one. */
export async function saveMeasurement(client:SupabaseClient,brandId:string,measurement:TregMeasurement):Promise<ImportStatus>{
 const row={run_id:measurement.run_id,content_hash:measurementHash(measurement),finished_at:measurement.finished_at,payload:measurement};
 const table=()=>client.from('seo_measurements');
 const missingTable=(error:{code?:string}|null)=>error&&(error.code==='42P01'||error.code==='PGRST205');
 for(let attempt=0;attempt<2;attempt++){
  const found=await table().select('id,content_hash,payload').eq('brand_id',brandId).eq('run_id',row.run_id).maybeSingle();
  if(missingTable(found.error))throw new ImportError(503,['데이터베이스에 측정 결과 표가 없습니다. 설치 가이드의 업데이트 절차대로 20261220150000_treg_measurements.sql을 적용하세요.']);
  if(found.error)throw new Error('저장된 측정 기록을 확인하지 못했습니다. 잠시 후 다시 시도하세요.');
  if(!found.data){
   const saved=await table().insert({...row,brand_id:brandId}).select('id').single();
   if(!saved.error)return 'created';
   if(saved.error.code==='23505')continue; // The same run was imported a moment ago; look again.
   throw new Error('측정 결과를 저장하지 못했습니다. 잠시 후 다시 시도하세요.');
  }
  if(found.data.content_hash===row.content_hash)return 'unchanged';
  const before=found.data.payload as TregMeasurement;
  if(!sameRun(before,measurement))throw new ImportError(409,['이미 가져온 실행과 번호는 같은데 질문이나 설정이 다릅니다. 파일을 직접 고치지 말고 새로 측정하세요.']);
  if(Date.parse(measurement.finished_at)<=Date.parse(before.finished_at))throw new ImportError(409,['이미 같은 실행의 더 새로운 결과가 저장되어 있습니다. 바꾸지 않았습니다.']);
  const updated=await table().update({...row,imported_at:new Date().toISOString()}).eq('id',found.data.id).eq('content_hash',found.data.content_hash).select('id').maybeSingle();
  if(updated.error)throw new Error('측정 결과를 저장하지 못했습니다. 잠시 후 다시 시도하세요.');
  if(updated.data)return 'updated';
 }
 throw new ImportError(409,['같은 실행을 동시에 가져오고 있습니다. 새로고침한 뒤 확인하세요.']);
}
