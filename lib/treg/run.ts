// Runs a measurement plan through the treg CLI. Money rules, in one place:
// - nothing is sent unless what was spent, what is in flight and this call's maximum fit under the cap;
// - every call is written to the journal before it is sent, with an idempotency key Treg honours for 24 hours,
//   so a lost answer is fetched again with the same key instead of being bought twice;
// - a refusal about money or sign-in stops the whole run. Nothing here can add funds.
import {appendFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {citedDomains,engineOrder,isOwnDomain,measurementEngines,measurementFormat,summarizeMeasurement,type MeasurementEngine,type MeasurementResult,type TregMeasurement} from '../measurement';
import {hostname} from '../grounding';
import {nameMentioned} from '../names';
import {errorCode,errorText,readPrice,tregEngines,type Answer,type Price} from './engines';
import type {MeasureConfig,Question} from './inputs';

export type ExecResult={stdout:string;stderr:string;missing?:boolean};
export type Exec=(args:string[],input?:string)=>Promise<ExecResult>;
export type Plan={run_id:string;created_at:string;config:MeasureConfig;questions:Question[]};
export type Prices=Record<string,Price>;
type Start={t:'start';job:string;attempt:number;key:string;reserve:number;estimate:number;at:string};
type End={t:'end';job:string;attempt:number;outcome:'answered'|'no_overview'|'failed'|'refused'|'unknown';charged:number;uncertain?:boolean;retry?:boolean;error?:string;file?:string;call_id?:string;at:string};
export type Entry=Start|End;

const keyLifetime=23*3600*1000,usd=(micro:number)=>micro/1e6;
export const formatUsd=(micro:number)=>'$'+usd(micro).toFixed(4);
const stopCodes:Record<string,string>={
 insufficient_balance:'Treg 잔액이 부족합니다. 충전은 사람이 직접 결정하세요.',funds_required:'Treg 팀에 충전이 필요합니다. 충전은 사람이 직접 결정하세요.',payment_required:'Treg에 로그인되어 있지 않습니다. treg login을 먼저 실행하세요.',
 own_key_required:'이 도구는 Treg 잔액으로 쓸 수 없습니다.',capability_pinned:'팀 관리자가 이 작업의 제공자를 고정했습니다.',member_spend_cap_reached:'Treg의 내 하루 지출 한도에 도달했습니다.',trial_allowance_reached:'Treg의 오늘 체험 한도를 다 썼습니다.',
};

export async function loadPrices(exec:Exec,engines:MeasurementEngine[]):Promise<Prices>{
 const prices:Prices={};
 for(const engine of engines){
  const r=await exec(['--json','catalog','get',tregEngines[engine].tool]);
  if(r.missing)throw new Error('treg 명령을 찾지 못했습니다. docs/SETUP.md의 "권장: Treg 자동 측정"을 따라 설치하세요.');
  let catalog:unknown;try{catalog=JSON.parse(r.stdout);}catch{throw new Error('Treg 카탈로그에서 가격을 읽지 못했습니다. 네트워크를 확인하고 다시 실행하세요. '+r.stderr.trim().slice(0,200));}
  prices[engine]=readPrice(engine,catalog);
 }
 return prices;
}
export function estimate(plan:Plan,prices:Prices){return plan.config.engines.reduce((sum,e)=>sum+prices[e].callMicro*plan.questions.length,0);}
export function suggestedCap(plan:Plan,prices:Prices,workers:number){
 const reserve=Math.max(...plan.config.engines.map(e=>prices[e].reserveMicro));
 return Math.ceil((estimate(plan,prices)*1.1+reserve*workers)/1e4)/100;
}

const jobId=(question:string,engine:string)=>question+'|'+engine;
export function readJournal(folder:string):Entry[]{
 const file=join(folder,'journal.jsonl');
 if(!existsSync(file))return [];
 // A crash can cut the last line short; every complete line before it still counts.
 return readFileSync(file,'utf8').split('\n').filter(Boolean).flatMap(line=>{try{return [JSON.parse(line) as Entry];}catch{return [];}});
}
type State={starts:Start[];ends:End[];open:Start|null};
function stateOf(entries:Entry[],job:string):State{
 const starts=entries.filter((e):e is Start=>e.t==='start'&&e.job===job),ends=entries.filter((e):e is End=>e.t==='end'&&e.job===job);
 return {starts,ends,open:starts.find(s=>!ends.some(e=>e.attempt===s.attempt))??null};
}
// Money already charged, plus the maximum of every call whose outcome is still unknown.
export function committed(entries:Entry[]){
 let charged=0,uncertain=0,calls=0;const ended=new Set<string>();
 for(const e of entries)if(e.t==='end'){ended.add(e.job+'#'+e.attempt);if(e.uncertain)uncertain+=e.charged;else charged+=e.charged;}
 for(const e of entries)if(e.t==='start'){calls++;if(!ended.has(e.job+'#'+e.attempt))uncertain+=e.reserve;}
 return {charged,uncertain,calls,total:charged+uncertain};
}

type Envelope={result:unknown;_treg:{http_status:number;charged_micro?:number;reserved_micro?:number;call_id?:string;replay?:boolean;upstream_failed?:string}};
function readEnvelope(stdout:string):Envelope|null{
 try{const v=JSON.parse(stdout);return v&&typeof v==='object'&&v._treg&&typeof v._treg.http_status==='number'?v:null;}catch{return null;}
}

export type RunOptions={capMicro:number;maxCalls:number;workers:number;retryFailed:boolean;exec:Exec;prices:Prices;log?:(line:string)=>void;wait?:(ms:number)=>Promise<void>;now?:()=>Date;signal?:{stopped:boolean}};
export type RunOutcome={stopped:string|null};

export async function runPlan(folder:string,plan:Plan,o:RunOptions):Promise<RunOutcome>{
 const now=o.now??(()=>new Date()),wait=o.wait??(ms=>new Promise<void>(r=>setTimeout(r,ms))),log=o.log??(()=>{});
 const journal=join(folder,'journal.jsonl'),entries=readJournal(folder);let stopped:string|null=null;
 mkdirSync(join(folder,'raw'),{recursive:true});
 if(existsSync(journal)&&!readFileSync(journal,'utf8').endsWith('\n'))appendFileSync(journal,'\n');
 const write=(entry:Entry)=>{appendFileSync(journal,JSON.stringify(entry)+'\n');entries.push(entry);};
 const stop=(reason:string)=>{stopped??=reason;};
 const halted=()=>{if(o.signal?.stopped)stop('사용자가 멈췄습니다.');return stopped!==null;};

 async function ask(job:string,question:Question,engine:MeasurementEngine):Promise<End|null>{
  const spec=tregEngines[engine],price=o.prices[engine];let start=stateOf(entries,job).open;
  if(start&&now().getTime()-Date.parse(start.at)>keyLifetime){
   // Too old to ask Treg for the stored answer. It may have been charged, so it keeps its full amount.
   const end:End={t:'end',job,attempt:start.attempt,outcome:'unknown',charged:start.reserve,uncertain:true,error:'응답을 받기 전에 중단되었고 24시간이 지나 결과를 되찾을 수 없습니다.',at:now().toISOString()};
   write(end);return end;
  }
  const spent=committed(entries);
  if(start&&spent.total>o.capMicro){stop(`비용 상한(${formatUsd(o.capMicro)})을 넘을 수 있어 멈췄습니다.`);return null;}
  if(!start){
   if(spent.calls>=o.maxCalls){stop(`호출 수 상한(${o.maxCalls}회)에 도달했습니다.`);return null;}
   if(spent.total+price.reserveMicro>o.capMicro){stop(`비용 상한(${formatUsd(o.capMicro)})을 넘을 수 있어 멈췄습니다.`);return null;}
   const attempt=stateOf(entries,job).starts.length+1;
   start={t:'start',job,attempt,key:createHash('sha256').update(`${plan.run_id}|${job}|${question.text}|${attempt}`).digest('hex').slice(0,48),reserve:price.reserveMicro,estimate:price.callMicro,at:now().toISOString()};
   write(start);
  }
  const end=(fields:Omit<End,'t'|'job'|'attempt'|'at'>):End=>{const e:End={t:'end',job,attempt:start!.attempt,...fields,at:now().toISOString()};write(e);return e;};
  const args=['--json','call',spec.tool,'--method','POST','--data','@-','--header','Idempotency-Key: '+start.key,'--header','X-Treg-Route-Max-Cost: '+usd(start.reserve),
   // Treg can answer a repeated question from its archive. A measurement needs today's answer.
   '--header','Cache-Control: no-cache'];
  for(let tries=0;tries<6;tries++){
   if(tries&&halted())return null;
   const r=await o.exec(args,JSON.stringify(spec.body(question.text,plan.config)));
   if(r.missing){stop('treg 명령을 찾지 못했습니다.');return end({outcome:'refused',charged:0,error:'treg 명령을 찾지 못했습니다.'});}
   const envelope=readEnvelope(r.stdout);
   if(!envelope){
    // Timeout or lost connection: Treg may have charged it. Ask again with the same key.
    if(tries>=2||halted())return null;
    await wait(5000);continue;
   }
   const meta=envelope._treg,code=errorCode(envelope.result),message=errorText(envelope.result);
   if(meta.http_status===409){await wait(15000);continue;} // The first call with this key is still running.
   if(meta.http_status===410)return end({outcome:'unknown',charged:start.reserve,uncertain:true,call_id:meta.call_id,error:'요금이 청구되었을 수 있지만 Treg에 답변이 남아 있지 않습니다.'});
   const file=`raw/${job.replace('|','_')}_${start.attempt}.json`;
   writeFileSync(join(folder,file),JSON.stringify({question:question.text,engine,tool:spec.tool,collected_at:now().toISOString(),response:envelope},null,1));
   // A replay reports no new charge, but the first call was paid: count what it was expected to cost.
   const charged=meta.replay?Math.max(meta.charged_micro??0,start.estimate):meta.charged_micro??meta.reserved_micro??0;
   const common={charged,...(meta.replay?{uncertain:true}:{}),file,call_id:meta.call_id};
   if(meta.http_status>=400){
    if(stopCodes[code]||meta.http_status===401||meta.http_status===402&&code!=='route_max_cost'){const reason=stopCodes[code]??(meta.http_status===401?stopCodes.payment_required:'Treg가 결제 문제로 호출을 거절했습니다.');stop(reason);return end({outcome:'refused',...common,error:reason});}
    const reason=code==='route_max_cost'?'실제 가격이 카탈로그보다 높아 호출하지 않았습니다.':message||code||'요청이 거절되었습니다.';
    return end({outcome:'failed',...common,retry:meta.http_status===429||meta.http_status>=500,error:`${reason} (HTTP ${meta.http_status})`});
   }
   const answer:Answer=meta.upstream_failed?{status:'failed',error:message||'제공자가 실패로 응답했습니다.'}:spec.read(envelope.result);
   return end(answer.status==='failed'?{outcome:'failed',...common,retry:true,error:answer.error}:{outcome:answer.status,...common});
  }
  return null;
 }

 async function work(job:string,question:Question,engine:MeasurementEngine){
  const before=stateOf(entries,job),last=before.ends.at(-1);
  if(last&&(last.outcome==='answered'||last.outcome==='no_overview'))return;
  // One automatic retry per question and engine. --retry-failed allows two more.
  let left=o.retryFailed?2:Math.max(0,2-before.ends.filter(e=>e.outcome!=='refused').length);
  if(before.open)left=Math.max(left,1);
  if(last&&!before.open&&!o.retryFailed&&!last.retry&&last.outcome!=='refused')return;
  while(left-->0&&!halted()){
   const result=await ask(job,question,engine);
   if(!result){log(`${question.id} ${measurementEngines[engine].label}: 받지 못함`);return;}
   const note=result.outcome==='answered'?'답변':result.outcome==='no_overview'?'AI 개요 없음':'실패 - '+result.error;
   log(`${question.id} ${measurementEngines[engine].label}: ${note} (${formatUsd(result.charged)})`);
   if(result.outcome!=='failed'||!result.retry)return;
   if(left>0&&!halted())await wait(5000);
  }
 }
 const jobs=plan.questions.flatMap(q=>plan.config.engines.map(e=>({job:jobId(q.id,e),q,e})));let cursor=0;
 await Promise.all(Array.from({length:Math.min(o.workers,jobs.length)},async()=>{while(cursor<jobs.length&&!halted()){const next=jobs[cursor++];await work(next.job,next.q,next.e);}}));
 return {stopped};
}

const cleanUrl=(value:string)=>{try{const u=new URL(value);return (u.origin+u.pathname).slice(0,1000);}catch{return null;}};
// Rebuilt from the journal and the raw files, so it can be made again at any time without a call.
export function buildMeasurement(folder:string,plan:Plan,now=new Date()):TregMeasurement{
 const entries=readJournal(folder),money=committed(entries),{config}=plan;
 const results=plan.questions.flatMap(q=>config.engines.map((engine):MeasurementResult=>{
  const {ends,open}=stateOf(entries,jobId(q.id,engine)),last=ends.findLast(e=>e.outcome==='answered'||e.outcome==='no_overview')??ends.findLast(e=>e.outcome!=='refused');
  const empty={question_id:q.id,engine,name_mentioned:null,own_cited:null,competitors_mentioned:[],cited_domains:[],own_urls:[]};
  if(!last)return open?{...empty,status:'failed',collected_at:open.at,error:'응답을 받지 못했습니다.'}:{...empty,status:'not_run',collected_at:null,error:null};
  if(last.outcome==='no_overview')return {...empty,status:'no_overview',collected_at:last.at,error:null};
  if(last.outcome!=='answered')return {...empty,status:'failed',collected_at:last.at,error:(last.error??'실패').slice(0,300)};
  const raw=JSON.parse(readFileSync(join(folder,last.file!),'utf8')),answer=tregEngines[engine].read(raw.response.result);
  if(answer.status!=='answered')return {...empty,status:'failed',collected_at:last.at,error:'저장한 원문을 읽지 못했습니다.'};
  // A name inside a link address is not a mention in the answer.
  const body=answer.text.replace(/https?:\/\/[^\s)\]>"']+/g,' ');
  const own=[...new Set(answer.urls.filter(u=>isOwnDomain(u,config.ownDomains)).map(cleanUrl).filter(u=>u!==null))].slice(0,20);
  const domains=[...new Set(answer.urls.map(hostname).filter(h=>/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(h)))].sort((a,b)=>Number(isOwnDomain(b,config.ownDomains))-Number(isOwnDomain(a,config.ownDomains)));
  return {question_id:q.id,engine,status:'answered',collected_at:raw.collected_at,name_mentioned:config.brandNames.some(n=>nameMentioned(body,n)),own_cited:own.length>0,competitors_mentioned:config.competitors.filter(c=>nameMentioned(body,c)),cited_domains:domains.slice(0,100),own_urls:own,error:null};
 }));
 const times=entries.map(e=>e.at).sort();
 return {format:measurementFormat,version:1,run_id:plan.run_id,started_at:times[0]??plan.created_at,finished_at:times.at(-1)??now.toISOString(),country:config.country,language:config.language,brand:{names:config.brandNames,domains:config.ownDomains},competitors:config.competitors,engines:engineOrder.filter(e=>config.engines.includes(e)),questions:plan.questions,results,cost:{charged_usd:usd(money.charged),uncertain_usd:usd(money.uncertain),calls:money.calls}};
}

const ratio=(n:number,total:number)=>total?`${n}/${total}`:'답 없음';
export function koreanSummary(m:TregMeasurement,stopped:string|null):string{
 const rows=summarizeMeasurement(m),sum=(f:(r:(typeof rows)[number])=>number)=>rows.reduce((n,r)=>n+f(r),0),notRun=sum(r=>r.notRun);
 const lines=[`# Treg 측정 요약 (${new Date(m.finished_at).toLocaleDateString('sv-SE')})`,'',`질문 ${m.questions.length}개, 엔진 ${m.engines.length}개, 국가 ${m.country}, 언어 ${m.language}. 비용 $${m.cost.charged_usd.toFixed(4)}${m.cost.uncertain_usd?` (확정되지 않은 금액 최대 $${m.cost.uncertain_usd.toFixed(4)} 별도)`:''}, 호출 ${m.cost.calls}회.`];
 if(stopped||notRun)lines.push('',`**끝까지 실행하지 못했습니다.** ${stopped??''} 묻지 않은 항목 ${notRun}개는 아래 수치에 들어 있지 않습니다.`);
 lines.push('','## 브랜드 이름을 넣지 않은 질문','','| 엔진 | 우리 사이트 인용 | 이름 언급 | AI 개요 없음 | 실패 |','|---|---|---|---|---|',...rows.map(r=>`| ${measurementEngines[r.engine].label} | ${ratio(r.discovery.own,r.discovery.answered)} | ${ratio(r.discovery.name,r.discovery.answered)} | ${r.engine==='ai_overviews'?r.noOverview:'-'} | ${r.failed} |`));
 if(rows.some(r=>r.branded.answered))lines.push('','## 브랜드 이름을 넣은 질문 (따로 봅니다)','','| 엔진 | 우리 사이트 인용 | 이름 언급 |','|---|---|---|',...rows.map(r=>`| ${measurementEngines[r.engine].label} | ${ratio(r.branded.own,r.branded.answered)} | ${ratio(r.branded.name,r.branded.answered)} |`));
 const domains=citedDomains(m);
 if(domains.length)lines.push('','## 많이 인용된 사이트','',...domains.map(d=>`- ${d.domain}${d.own?' (우리 사이트)':''}: 답변 ${d.answers}개`));
 lines.push('','분모는 답을 받은 수입니다. 실패와 "AI 개요 없음"은 "언급 없음"으로 세지 않습니다. 이 두 열은 브랜드 이름을 넣은 질문까지 합한 수입니다. 질문과 엔진마다 답은 하나뿐이라 작은 변화는 우연일 수 있습니다. 로그인하지 않은 화면의 답이며 고객이 보는 답과 다를 수 있습니다. Perplexity는 소비자 화면이 아니라 API 모델의 답입니다.');
 return lines.join('\n')+'\n';
}
