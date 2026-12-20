import {authorize,apiError} from '@/lib/auth';
import {ImportError,readMeasurement,readMeasurementText,saveMeasurement} from '@/lib/measurement-import';

export const runtime='nodejs';
export const maxDuration=30;
// Imports a result file measured elsewhere. This route never calls Treg and never sees its key.
export async function POST(request:Request){
 try{
  const {client}=await authorize(request);
  const brandId=new URL(request.url).searchParams.get('brand')??'';
  const text=await readMeasurementText(request);
  const {data:brand}=await client.from('seo_brands').select('id,domain').eq('id',brandId).maybeSingle();
  if(!brand)throw new ImportError(400,['브랜드를 찾을 수 없습니다. 브랜드를 다시 선택하세요.']);
  const measurement=readMeasurement(text,brand.domain);
  const status=await saveMeasurement(client,brand.id,measurement);
  return Response.json({status,runId:measurement.run_id},{status:status==='created'?201:200});
 }catch(error){
  if(error instanceof ImportError)return Response.json({error:error.message,issues:error.issues},{status:error.status});
  return apiError(error);
 }
}
