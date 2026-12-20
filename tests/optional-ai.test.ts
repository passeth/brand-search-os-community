import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {gatewayConfigured,collectorError} from '../lib/collector-health';
import {GET as monitorCron} from '../app/api/cron/monitor/route';
import {GET as googleCron} from '../app/api/cron/google/route';

const secret='s'.repeat(40);
const names=['CRON_SECRET','AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] as const;
/** Runs with an isolated environment and a fetch stub; records every outgoing URL. */
async function isolated(env:Partial<Record<typeof names[number],string>>,rpc:Record<string,{status?:number;body:unknown}>,run:()=>Promise<void>){
 const saved=Object.fromEntries(names.map(n=>[n,process.env[n]])),realFetch=globalThis.fetch,calls:string[]=[];
 for(const n of names)delete process.env[n];
 Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(24)},env);
 globalThis.fetch=(async(input:RequestInfo|URL)=>{const url=String(input instanceof Request?input.url:input);calls.push(url);const hit=rpc[url.split('/rpc/')[1]];return hit?Response.json(hit.body,{status:hit.status??200}):Response.json({message:'unexpected'},{status:500});}) as typeof fetch;
 try{await run();}finally{globalThis.fetch=realFetch;for(const n of names){if(saved[n]===undefined)delete process.env[n];else process.env[n]=saved[n];}}
 return calls;
}
const call=(get:(r:Request)=>Promise<Response>,token?:string)=>get(new Request('http://127.0.0.1:3000/api/cron',{headers:token?{authorization:`Bearer ${token}`}:{}}));

test('gateway detection accepts key, OIDC env and Vercel header, and treats blanks as not connected',()=>{
 assert.equal(gatewayConfigured(undefined,{}),false);
 assert.equal(gatewayConfigured(undefined,{AI_GATEWAY_API_KEY:'  '}),false);
 assert.equal(gatewayConfigured(undefined,{AI_GATEWAY_API_KEY:'key'}),true);
 assert.equal(gatewayConfigured(undefined,{VERCEL_OIDC_TOKEN:'token'}),true);
 assert.equal(gatewayConfigured({headers:new Headers({'x-vercel-oidc-token':'token'})},{}),true);
 assert.match(collectorError('not_connected').message,/선택 기능/);
});
test('daily triggers are quiet and make no request when scheduled work was never configured',async()=>{
 const calls=await isolated({},{},async()=>{
  for(const get of [monitorCron,googleCron]){const r=await call(get);assert.equal(r.status,200);assert.equal((await r.json()).code,'cron_not_configured');}
 });
 assert.deepEqual(calls,[]);
});
test('a configured secret is still required on both workers',async()=>{
 const calls=await isolated({CRON_SECRET:secret},{},async()=>{
  for(const get of [monitorCron,googleCron])for(const token of [undefined,'wrong','t'.repeat(40)])assert.equal((await call(get,token)).status,401);
 });
 assert.deepEqual(calls,[]);
});
test('no enabled schedule ends as idle without contacting a Gateway or claiming work',async()=>{
 const calls=await isolated({CRON_SECRET:secret},{seo_reap_monitor_runs:{body:0},seo_enabled_schedule_count:{body:0}},async()=>{
  const r=await call(monitorCron,secret);assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'idle',code:'no_enabled_schedule',claimed:0,reaped:0});
 });
 assert.deepEqual(calls.map(u=>u.split('/rpc/')[1]),['seo_reap_monitor_runs','seo_enabled_schedule_count']);
});
test('an enabled schedule without a Gateway is reported, also on a database without the new function',async()=>{
 for(const count of [{body:2},{status:404,body:{code:'PGRST202',message:'missing'}}]){
  const calls=await isolated({CRON_SECRET:secret},{seo_reap_monitor_runs:{body:1},seo_enabled_schedule_count:count},async()=>{
   const r=await call(monitorCron,secret),body=await r.json();assert.equal(r.status,503);assert.equal(body.code,'not_connected');assert.equal(body.claimed,0);assert.equal(body.reaped,1);
  });
  assert.ok(calls.every(u=>u.startsWith('http://127.0.0.1:54321/')&&!u.includes('seo_claim_monitor_runs')));
 }
});
test('AI routes check the connection before spending the hourly quota',()=>{
 for(const route of ['observe','prompts','content']){const s=readFileSync(`app/api/${route}/route.ts`,'utf8');assert.ok(s.indexOf('gatewayConfigured(request)')>0&&s.indexOf('gatewayConfigured(request)')<s.indexOf("rpc('seo_reserve_audit')"),route);}
 const s=readFileSync('app/api/strategy/route.ts','utf8');assert.match(s,/mode==='ai'\)\{if\(!gatewayConfigured\(request\)\)return notConnectedResponse\(\);const quota=/);
});
