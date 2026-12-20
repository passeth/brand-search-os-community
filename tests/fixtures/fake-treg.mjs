#!/usr/bin/env node
// Stands in for the treg CLI in tests. Every question, answer, shop and price here is invented; nothing leaves this
// computer. Use it as a module (createFakeTreg) or as a command: TREG_BIN=tests/fixtures/fake-treg.mjs
import {appendFileSync,existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const catalog={
 'cloro.ai-search.chatgpt.scrape':{type:'per_success',value:5,currency:'credit',unit:'call',usd:0.002},
 'cloro.ai-search.gemini.scrape':{type:'per_success',value:4,currency:'credit',unit:'call',usd:0.0016},
 'cloro.google.serp.ai_mode':{type:'per_success',value:4,currency:'credit',unit:'call',usd:0.0016},
 'cloro.google.serp.organic':{type:'per_success',value:3,currency:'credit',unit:'call',worst_case:23,usd:0.0012},
 'dataforseo.ai-optimization-perplexity-llm-responses-live':{type:'per_call',value:0.005861,currency:'USD',unit:'call',usd:0.005861},
};
export const prices={chatgpt:2000,gemini:1600,ai_mode:1600,ai_overviews:2000,perplexity:5861};
const sources=own=>[{position:1,url:'https://guide.example/repair?utm_source=chatgpt.com',label:'가상 안내',description:''},...(own?[{position:2,url:'https://www.bike-repair.example/price?utm_source=chatgpt.com#table',label:'예시자전거',description:''}]:[])];

// The same question always gets the same invented answer. `round` lets a second run differ from the first.
function answer(tool,question,round){
 const price=question.includes('비용')||question.includes('가격'),own=price||round>1&&question.includes('체인'),branded=question.includes('예시자전거');
 const text=own?'가상의 답변입니다. 펑크 수리는 예시자전거에서 할 수 있습니다.':branded?'가상의 답변입니다. 예시자전거는 자전거 수리점입니다.':'가상의 답변입니다. 바퀴살공방은 수리 방법을 안내합니다.';
 if(tool.startsWith('dataforseo'))return {status_code:20000,tasks:[{status_code:20000,status_message:'Ok.',cost:0.005861,result:[{model_name:'sonar',items:[{type:'message',sections:[{type:'text',text,annotations:sources(own).map(s=>({title:s.label,url:s.url,text:null}))}]}]}]}]};
 if(tool==='cloro.google.serp.organic')return {success:true,result:{organicResults:[{position:1,title:'가상',link:'https://guide.example/'}],...(question.includes('공구')?{}:{aioverview:{text,sources:sources(own),citationPills:[]}})}};
 return {success:true,result:{text,sources:sources(own),citationPills:[]}};
}

// scenario.fail: {'<tool part>|<question part>': times}. scenario.lose: same shape, but Treg charges and the reply is lost.
// scenario.refuse: an error code Treg returns for every call, such as insufficient_balance.
/**
 * @param {{fail?:Record<string,number>;lose?:Record<string,number>;refuse?:string;balance?:number;round?:number}} scenario
 * @param {{answers:Record<string,unknown>;calls:{tool:string;question:string;key:string;charged:number;replay?:boolean;headers?:Record<string,string>;body?:unknown}[];failed:Record<string,number>}} state
 */
export function createFakeTreg(scenario={},state={answers:{},calls:[],failed:{}}){
 const hits=(rules,tool,question,kind)=>Object.entries(rules??{}).some(([rule,times])=>{const [t,q]=rule.split('|'),key=kind+rule;if(!tool.includes(t)||!question.includes(q))return false;state.failed[key]=(state.failed[key]??0)+1;return state.failed[key]<=times;});
 const reply=(result,status,extra={})=>({stdout:JSON.stringify({result,_treg:{http_status:status,call_id:'fake-'+state.calls.length,...extra}})+'\n',stderr:''});
 /** @param {string[]} args @param {string} input */
 async function exec(args,input=''){
  const [json,command,...rest]=args;
  if(json!=='--json')throw new Error('The script must read JSON output');
  if(command==='balance')return {stdout:JSON.stringify({balance_micro:scenario.balance??5000000}),stderr:''};
  if(command==='catalog')return {stdout:JSON.stringify({endpoint:{id:rest[1],cost:catalog[rest[1]]}}),stderr:''};
  if(command!=='call')throw new Error('Unexpected treg command: '+command);
  const tool=rest[0],headers=Object.fromEntries(rest.flatMap((v,i)=>rest[i-1]==='--header'?[v.split(/: (.*)/s).slice(0,2)]:[]));
  const body=JSON.parse(input),request=Array.isArray(body)?body[0]:body,question=request.prompt??request.query??request.user_prompt;
  const key=headers['Idempotency-Key'],cost=catalog[tool],charge=Math.round((cost.usd+(request.include?.aioverview?2*cost.usd/cost.value:0))*1e6),hold=cost.worst_case?cost.usd/cost.value*cost.worst_case:charge/1e6;
  if(state.answers[key]){state.calls.push({tool,question,key,charged:0,replay:true});return reply(state.answers[key],200,{charged_micro:0,replay:true});}
  const record=charged=>state.calls.push({tool,question,key,charged,headers,body});
  if(scenario.refuse){record(0);return reply({detail:{error:scenario.refuse,message:'refused'}},scenario.refuse==='insufficient_balance'||scenario.refuse==='payment_required'?402:403);}
  if(Number(headers['X-Treg-Route-Max-Cost'])<hold){record(0);return reply({detail:{error:'route_max_cost',message:'over the ceiling'}},402);}
  if(hits(scenario.fail,tool,question,'f')){record(0);return reply({success:false,error:{code:'EXTRACTION_FAILED',message:'가상 실패'}},200,{charged_micro:0});}
  const result=answer(tool,question,scenario.round??1);
  state.answers[key]=result;record(charge);
  if(hits(scenario.lose,tool,question,'l'))return {stdout:'',stderr:'timed out'};
  return reply(result,200,{charged_micro:charge});
 }
 return {exec,state,charged:()=>state.calls.reduce((sum,c)=>sum+c.charged,0)};
}

if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 const folder=process.env.FAKE_TREG_STATE??join(process.cwd(),'.fake-treg'),log=join(folder,'calls.jsonl');mkdirSync(folder,{recursive:true});
 let input='';if(process.argv.includes('@-'))for await(const chunk of process.stdin)input+=chunk;
 const fake=createFakeTreg(JSON.parse(process.env.FAKE_TREG_SCENARIO??'{}')),stored=process.argv.flatMap(a=>a.startsWith('Idempotency-Key: ')?[join(folder,a.slice(17)+'.json')]:[])[0];
 if(stored&&existsSync(stored))Object.assign(fake.state.answers,JSON.parse(readFileSync(stored,'utf8')));
 const r=await fake.exec(process.argv.slice(2),input);
 if(stored&&Object.keys(fake.state.answers).length)writeFileSync(stored,JSON.stringify(fake.state.answers));
 for(const call of fake.state.calls)appendFileSync(log,JSON.stringify(call)+'\n');
 process.stdout.write(r.stdout);process.stderr.write(r.stderr);process.exitCode=JSON.parse(r.stdout||'{}')._treg?.http_status>=400||!r.stdout?1:0;
}
