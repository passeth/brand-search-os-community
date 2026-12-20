import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {SupabaseClient} from '@supabase/supabase-js';
import {POST} from '../app/api/measurements/route';
import {ImportError,measurementHash,readMeasurement,readMeasurementText,saveMeasurement} from '../lib/measurement-import';
import {maxMeasurementBytes,pairedChange,parseMeasurement,previousMeasurement,summarizeMeasurement,type TregMeasurement} from '../lib/measurement';

// Fictional brand and invented answers; made with the fake treg in tests/fixtures.
const files=[1,2].map(n=>readFileSync(`tests/fixtures/treg-result-${n}.json`,'utf8')),[first,second]=files;
const now=new Date('2026-12-20T00:00:00Z'),home='https://www.bike-repair.example';
const changed=(edit:(m:TregMeasurement&Record<string,unknown>)=>void,text=second)=>{const m=JSON.parse(text);edit(m);return JSON.stringify(m);};
const refused=(text:string,pattern:RegExp,domain=home)=>assert.throws(()=>readMeasurement(text,domain,now),(e:unknown)=>{assert.ok(e instanceof ImportError);assert.equal(e.status,400);assert.match(e.message,pattern);return true;});

/** Keeps rows like the real table does: one per brand and run, JSON keys in another order. */
function memoryDb(){
 const rows:Record<string,unknown>[]=[];let writes=0;
 const reorder=(v:unknown):unknown=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.length-b.length||a.localeCompare(b)).map(([k,x])=>[k,reorder(x)])):v;
 const query=(change?:Record<string,unknown>)=>{const filters:[string,unknown][]=[];const q={select:()=>q,eq:(k:string,v:unknown)=>{filters.push([k,v]);return q;},
  maybeSingle:async()=>{const hit=rows.find(r=>filters.every(([k,v])=>r[k]===v));if(hit&&change){writes++;Object.assign(hit,reorder(change));}return {data:hit??null,error:null};}};return q;};
 const client={from:(table:string)=>{assert.equal(table,'seo_measurements','Imported results must not reach seo_observations');return {select:()=>query(),update:(change:Record<string,unknown>)=>query(change),
  insert:(row:Record<string,unknown>)=>({select:()=>({single:async()=>{if(rows.some(r=>r.brand_id===row.brand_id&&r.run_id===row.run_id))return {data:null,error:{code:'23505'}};writes++;rows.push({id:'row-'+rows.length,...reorder(row) as object});return {data:{},error:null};}})})};}};
 return {client:client as unknown as SupabaseClient,rows,writes:()=>writes};
}

test('a valid file is stored once, and importing it again changes nothing',async()=>{
 const db=memoryDb(),m=readMeasurement(second,home,now);
 assert.equal(await saveMeasurement(db.client,'brand-a',m),'created');
 assert.equal(await saveMeasurement(db.client,'brand-a',m),'unchanged');
 assert.equal(await saveMeasurement(db.client,'brand-a',readMeasurement('\uFEFF'+JSON.stringify(JSON.parse(second)),home,now)),'unchanged','Spacing in the file does not matter');
 assert.equal(db.rows.length,1);assert.equal(db.writes(),1);
});

test('a resumed run replaces its earlier file, an older or edited one does not',async()=>{
 const db=memoryDb(),full=readMeasurement(second,home,now);
 const part=readMeasurement(changed(m=>{Object.assign(m.results[19],{status:'not_run',collected_at:null,name_mentioned:null,own_cited:null,competitors_mentioned:[],cited_domains:[],own_urls:[]});m.finished_at='2026-12-18T01:01:00.000Z';m.cost.calls=19;}),home,now);
 assert.equal(await saveMeasurement(db.client,'brand-a',part),'created');
 assert.equal(await saveMeasurement(db.client,'brand-a',full),'updated');
 assert.equal(db.rows.length,1);assert.equal(db.rows[0].content_hash,measurementHash(full));
 await assert.rejects(saveMeasurement(db.client,'brand-a',part),(e:ImportError)=>e.status===409&&/더 새로운 결과/.test(e.message));
 const other=readMeasurement(changed(m=>{m.questions[0].text='다른 질문입니다?';m.finished_at='2026-12-19T01:00:00.000Z';}),home,now);
 await assert.rejects(saveMeasurement(db.client,'brand-a',other),(e:ImportError)=>e.status===409&&/새로 측정/.test(e.message));
 assert.equal(db.rows[0].content_hash,measurementHash(full));
});

test('broken or foreign files are refused with a readable reason',()=>{
 refused('not json',/JSON 파일로 읽을 수 없습니다/);
 refused('{"questions":[]}',/Treg 측정 결과 파일이 아닙니다/);
 refused(changed(m=>{(m as {version:number}).version=2;}),/지원하지 않는 파일 버전/);
 refused(changed(m=>{m.results.pop();}),/19개만 있습니다/);
 refused(changed(m=>{m.results.push(m.results[0]);}),/두 번 들어/);
 refused(changed(m=>{m.results[0].own_cited=false;}),/출처 목록과 맞지 않습니다/);
 refused(changed(m=>{m.finished_at='2027-12-18T01:00:00.000Z';}),/미래입니다/);
 refused(changed(m=>{m.results.find(r=>r.status==='no_overview')!.name_mentioned=false;}),/답이 없는 결과에/);
 refused(changed(m=>{m.results[0].own_urls=['javascript:alert(1)'];}),/판정 값이 올바르지 않습니다/);
 refused(second,/다른 브랜드의 파일입니다/,'https://another-team.example');
});

test('unknown content in a file is dropped, not stored',()=>{
 const m=readMeasurement(changed(m=>{m.api_key='synthetic';(m.results[0] as Record<string,unknown>).raw_answer='x';}),home,now);
 assert.ok(!JSON.stringify(m).includes('synthetic')&&!JSON.stringify(m).includes('raw_answer'));
});

test('the latest run is compared with the previous one, with denominators',()=>{
 const [a,b]=files.map(f=>parseMeasurement(JSON.parse(f),now));
 assert.equal(previousMeasurement([b,a],b)?.run_id,a.run_id);assert.equal(previousMeasurement([b,a],a),null);
 const gemini=(m:TregMeasurement)=>summarizeMeasurement(m).find(s=>s.engine==='gemini')!;
 assert.deepEqual(gemini(a).discovery,{answered:2,name:1,own:1},'A failed call shrinks the denominator instead of counting as not mentioned');assert.equal(gemini(a).failed,1);
 assert.deepEqual(gemini(b).discovery,{answered:3,name:2,own:2});
 assert.deepEqual(pairedChange(b,a,'gemini'),{questions:2,nameBefore:1,nameAfter:1,ownBefore:1,ownAfter:1},'Only questions answered in both runs');
 assert.deepEqual(pairedChange(b,a,'chatgpt'),{questions:3,nameBefore:1,nameAfter:2,ownBefore:1,ownAfter:2});
 assert.equal(summarizeMeasurement(b).find(s=>s.engine==='ai_overviews')!.noOverview,1);
 const abroad={...a,country:'US'};assert.equal(previousMeasurement([b,abroad],b),null,'Another country is not a comparison');
});

test('an oversized body is refused whatever its length header says',async()=>{
 const body=()=>new ReadableStream({start(c){for(let i=0;i<5;i++)c.enqueue(new Uint8Array(maxMeasurementBytes/4));c.close();}});
 const request=(headers:Record<string,string>={})=>new Request('http://127.0.0.1:3000/api/measurements',{method:'POST',body:body(),headers,duplex:'half'} as RequestInit);
 for(const r of [request(),request({'content-length':'10'}),request({'content-length':String(maxMeasurementBytes+1)})])await assert.rejects(readMeasurementText(r),(e:ImportError)=>e.status===413&&/최대 1MB/.test(e.message));
});

test('the route asks for sign-in and membership before it reads a file',async()=>{
 const saved={url:process.env.NEXT_PUBLIC_SUPABASE_URL,key:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,fetch:globalThis.fetch};
 process.env.NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:54321';process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_'+'x'.repeat(24);
 let member=true;const calls:string[]=[];
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=new URL(String(input instanceof Request?input.url:input)),method=init?.method??'GET';calls.push(method+' '+url.pathname);
  if(url.pathname==='/auth/v1/user')return Response.json({id:'user-a',aud:'authenticated'});
  if(url.pathname==='/rest/v1/seo_members')return Response.json(member?[{user_id:'user-a'}]:[]);
  if(url.pathname==='/rest/v1/seo_brands')return Response.json(url.searchParams.get('id')==='eq.brand-a'?[{id:'brand-a',domain:home}]:[]);
  if(url.pathname==='/rest/v1/seo_measurements')return method==='POST'?Response.json({id:'row'},{status:201}):Response.json([]);
  return Response.json({message:'unexpected'},{status:500});
 }) as typeof fetch;
 const post=(text:string,brand='brand-a',token:string|null='token')=>POST(new Request('http://127.0.0.1:3000/api/measurements?brand='+brand,{method:'POST',body:text,headers:token?{authorization:'Bearer '+token}:{}}));
 const past=first;
 try{
  assert.equal((await post(past,'brand-a',null)).status,401);assert.equal(calls.length,0);
  member=false;assert.equal((await post(past)).status,403);assert.ok(!calls.some(c=>/seo_brands|seo_measurements/.test(c)));
  member=true;assert.equal((await post(past,'brand-b')).status,400,'A brand this member cannot see');assert.ok(!calls.includes('POST /rest/v1/seo_measurements'));
  const bad=await post('{}');assert.equal(bad.status,400);assert.ok(Array.isArray((await bad.json()).issues));
  assert.equal((await post('x'.repeat(maxMeasurementBytes+1))).status,413);assert.ok(!calls.includes('POST /rest/v1/seo_measurements'));
  const ok=await post(past);assert.equal(ok.status,201);assert.deepEqual(await ok.json(),{status:'created',runId:'2026-11-20-fa1e01'});
  assert.ok(calls.every(c=>!/treg/i.test(c)));
 }finally{globalThis.fetch=saved.fetch;for(const [name,value] of [['NEXT_PUBLIC_SUPABASE_URL',saved.url],['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',saved.key]] as const){if(value===undefined)delete process.env[name];else process.env[name]=value;}}
});
