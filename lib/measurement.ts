// The result file that scripts/treg-measure.ts writes and the app imports. No app or network imports here:
// the script must run without the app, and the app must not trust anything it can work out itself.
import {domainMatches,hostname} from './grounding';
import {nameMentioned} from './names';

export const measurementFormat='brand-search-os.treg-measurement';
export const maxMeasurementBytes=1024*1024;
export const maxQuestions=50;
export const measurementEngines={
 chatgpt:{label:'ChatGPT',surface:'서비스 화면'},
 gemini:{label:'Gemini',surface:'서비스 화면'},
 ai_mode:{label:'Google AI 모드',surface:'서비스 화면'},
 ai_overviews:{label:'Google AI 개요',surface:'서비스 화면'},
 perplexity:{label:'Perplexity (API 모델)',surface:'API 모델'},
} as const;
export type MeasurementEngine=keyof typeof measurementEngines;
export const engineOrder=Object.keys(measurementEngines) as MeasurementEngine[];

// failed: no usable answer came back. no_overview: Google showed no AI Overview. not_run: stopped before asking.
// None of the three says anything about the brand, so none of them is counted as "not mentioned".
export type MeasurementStatus='answered'|'no_overview'|'failed'|'not_run';
export type MeasurementResult={question_id:string;engine:MeasurementEngine;status:MeasurementStatus;collected_at:string|null;name_mentioned:boolean|null;own_cited:boolean|null;competitors_mentioned:string[];cited_domains:string[];own_urls:string[];error:string|null};
export type TregMeasurement={
 format:typeof measurementFormat;version:1;run_id:string;started_at:string;finished_at:string;country:string;language:string;
 brand:{names:string[];domains:string[]};competitors:string[];engines:MeasurementEngine[];
 questions:{id:string;text:string}[];results:MeasurementResult[];
 cost:{charged_usd:number;uncertain_usd:number;calls:number};
};

export class MeasurementError extends Error{
 issues:string[];
 constructor(issues:string[]){super(issues.join(' '));this.name='MeasurementError';this.issues=issues;}
}

export function isBranded(text:string,names:string[]){return names.some(name=>nameMentioned(text,name));}
export function isOwnDomain(value:string,domains:string[]){return domains.some(domain=>domainMatches(value,domain));}

type Dict=Record<string,unknown>;
const isObject=(v:unknown):v is Dict=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isDomain=(v:unknown):v is string=>typeof v==='string'&&v.length<=253&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(v);
const isDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const isText=(v:unknown,max:number):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const isMoney=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000;

// Returns a new object made only of known fields, so unknown content in a file is never stored.
export function parseMeasurement(input:unknown,now=new Date()):TregMeasurement{
 const issues:string[]=[];
 const fail=(message:string)=>{if(issues.length<8)issues.push(message);};
 if(!isObject(input)||input.format!==measurementFormat)throw new MeasurementError(['Treg 측정 결과 파일이 아닙니다. 측정 폴더의 result.json을 선택하세요.']);
 if(input.version!==1)throw new MeasurementError([`지원하지 않는 파일 버전입니다(${String(input.version).slice(0,20)}). 앱과 측정 스크립트를 같은 버전으로 맞추세요.`]);
 if(typeof input.run_id!=='string'||!/^[a-z0-9-]{8,64}$/.test(input.run_id))fail('run_id 형식이 올바르지 않습니다.');
 if(typeof input.country!=='string'||!/^[A-Z]{2}$/.test(input.country))fail('country는 KR 같은 두 글자 국가 코드여야 합니다.');
 if(typeof input.language!=='string'||!/^[a-z]{2}$/.test(input.language))fail('language는 ko 같은 두 글자 언어 코드여야 합니다.');
 if(!isDate(input.started_at)||!isDate(input.finished_at))fail('측정 시각(started_at, finished_at)을 읽을 수 없습니다.');
 else{
  if(Date.parse(input.started_at)>Date.parse(input.finished_at))fail('끝난 시각이 시작 시각보다 빠릅니다.');
  if(Date.parse(input.finished_at)>now.getTime()+86400000)fail('측정 시각이 미래입니다. 측정한 컴퓨터의 시계를 확인하세요.');
 }
 const brand=isObject(input.brand)?input.brand:{};
 const list=<T,>(value:unknown,test:(v:unknown)=>v is T,min:number,max:number,label:string):T[]=>{
  if(!Array.isArray(value)||value.length<min||value.length>max||!value.every(test)||new Set(value).size!==value.length){fail(`${label} 목록이 올바르지 않습니다.`);return [];}
  return [...value];
 };
 const name=(v:unknown):v is string=>isText(v,200);
 const names=list(brand.names,name,1,10,'브랜드 이름(brand.names)'),domains=list(brand.domains,isDomain,1,20,'우리 도메인(brand.domains)'),competitors=list(input.competitors,name,0,10,'비교 브랜드(competitors)');
 const engines=list(input.engines,(v:unknown):v is MeasurementEngine=>typeof v==='string'&&Object.hasOwn(measurementEngines,v),1,engineOrder.length,'엔진(engines)');
 const questions:{id:string;text:string}[]=[],ids=new Set<string>(),texts=new Set<string>();
 if(!Array.isArray(input.questions)||!input.questions.length||input.questions.length>maxQuestions)fail(`질문은 1~${maxQuestions}개여야 합니다.`);
 else for(const [i,q] of input.questions.entries()){
  if(!isObject(q)||typeof q.id!=='string'||!/^Q\d{1,3}$/.test(q.id)||!isText(q.text,500)){fail(`${i+1}번째 질문의 번호나 문장이 올바르지 않습니다.`);continue;}
  if(ids.has(q.id)||texts.has(q.text)){fail(`질문 ${q.id}이(가) 중복되어 있습니다.`);continue;}
  ids.add(q.id);texts.add(q.text);questions.push({id:q.id,text:q.text});
 }
 const results:MeasurementResult[]=[],seen=new Set<string>();
 if(!Array.isArray(input.results)||input.results.length>maxQuestions*engineOrder.length)fail('결과(results) 목록이 없거나 너무 깁니다.');
 else for(const row of input.results){
  const where=isObject(row)?`${String(row.question_id).slice(0,10)}·${String(row.engine).slice(0,20)}`:'알 수 없는 결과';
  if(!isObject(row)||typeof row.question_id!=='string'||!ids.has(row.question_id)||!engines.includes(row.engine as MeasurementEngine)){fail(`${where}: 질문이나 엔진이 목록에 없습니다.`);continue;}
  const key=row.question_id+'|'+row.engine;
  if(seen.has(key)){fail(`${where}: 같은 결과가 두 번 들어 있습니다.`);continue;}
  seen.add(key);
  const status=row.status as MeasurementStatus,base={question_id:row.question_id,engine:row.engine as MeasurementEngine,status};
  if(status==='no_overview'&&row.engine!=='ai_overviews'){fail(`${where}: 이 엔진에는 'AI 개요 없음' 상태가 없습니다.`);continue;}
  if(status==='failed'||status==='no_overview'||status==='not_run'){
   // A missing answer must not arrive dressed as "not mentioned".
   if(row.name_mentioned!==null||row.own_cited!==null){fail(`${where}: 답이 없는 결과에 이름·인용 판정이 들어 있습니다.`);continue;}
   if(row.error!==null&&!isText(row.error,300)){fail(`${where}: 오류 설명이 올바르지 않습니다.`);continue;}
   if(row.collected_at!==null&&!isDate(row.collected_at)){fail(`${where}: 수집 시각이 올바르지 않습니다.`);continue;}
   results.push({...base,collected_at:row.collected_at as string|null,name_mentioned:null,own_cited:null,competitors_mentioned:[],cited_domains:[],own_urls:[],error:row.error as string|null});continue;
  }
  if(status!=='answered'){fail(`${where}: 알 수 없는 상태입니다.`);continue;}
  const cited=Array.isArray(row.cited_domains)&&row.cited_domains.length<=100&&row.cited_domains.every(isDomain)?[...new Set(row.cited_domains)]:null;
  const own=Array.isArray(row.own_urls)&&row.own_urls.length<=20&&row.own_urls.every(u=>typeof u==='string'&&u.length<=1000&&/^https?:\/\//.test(u)&&isOwnDomain(u,domains))?row.own_urls as string[]:null;
  const rivals=Array.isArray(row.competitors_mentioned)&&row.competitors_mentioned.every(c=>competitors.includes(c as string))?[...new Set(row.competitors_mentioned as string[])]:null;
  if(!isDate(row.collected_at)||typeof row.name_mentioned!=='boolean'||typeof row.own_cited!=='boolean'||!cited||!own||!rivals){fail(`${where}: 답변 판정 값이 올바르지 않습니다.`);continue;}
  if(row.own_cited!==cited.some(d=>isOwnDomain(d,domains))||row.own_cited!==own.length>0){fail(`${where}: 우리 사이트 인용 표시가 출처 목록과 맞지 않습니다.`);continue;}
  results.push({...base,collected_at:row.collected_at,name_mentioned:row.name_mentioned,own_cited:row.own_cited,competitors_mentioned:rivals,cited_domains:cited,own_urls:own,error:null});
 }
 if(!issues.length&&results.length!==questions.length*engines.length)fail(`질문 ${questions.length}개 × 엔진 ${engines.length}개의 결과가 모두 있어야 하는데 ${results.length}개만 있습니다.`);
 if(!issues.length&&!results.some(r=>r.status!=='not_run'))fail('실행한 결과가 하나도 없습니다.');
 const cost=isObject(input.cost)?input.cost:{};
 if(!isMoney(cost.charged_usd)||!isMoney(cost.uncertain_usd)||!Number.isInteger(cost.calls)||(cost.calls as number)<0||(cost.calls as number)>10000)fail('비용(cost) 값이 올바르지 않습니다.');
 if(issues.length)throw new MeasurementError(issues);
 return {format:measurementFormat,version:1,run_id:input.run_id as string,started_at:input.started_at as string,finished_at:input.finished_at as string,country:input.country as string,language:input.language as string,brand:{names,domains},competitors,engines,questions,results,cost:{charged_usd:cost.charged_usd as number,uncertain_usd:cost.uncertain_usd as number,calls:cost.calls as number}};
}

export type Count={answered:number;name:number;own:number};
export type EngineSummary={engine:MeasurementEngine;discovery:Count;branded:Count;failed:number;noOverview:number;notRun:number};
// n/N per engine. N is the number of answers received, with brand-name questions kept apart.
export function summarizeMeasurement(m:TregMeasurement):EngineSummary[]{
 const branded=new Set(m.questions.filter(q=>isBranded(q.text,m.brand.names)).map(q=>q.id));
 const count=(rows:MeasurementResult[]):Count=>({answered:rows.length,name:rows.filter(r=>r.name_mentioned).length,own:rows.filter(r=>r.own_cited).length});
 return engineOrder.filter(e=>m.engines.includes(e)).map(engine=>{
  const rows=m.results.filter(r=>r.engine===engine),answered=rows.filter(r=>r.status==='answered');
  return {engine,discovery:count(answered.filter(r=>!branded.has(r.question_id))),branded:count(answered.filter(r=>branded.has(r.question_id))),failed:rows.filter(r=>r.status==='failed').length,noOverview:rows.filter(r=>r.status==='no_overview').length,notRun:rows.filter(r=>r.status==='not_run').length};
 });
}

export function citedDomains(m:TregMeasurement,limit=10){
 const counts=new Map<string,number>();
 for(const r of m.results)for(const d of r.cited_domains)counts.set(d,(counts.get(d)??0)+1);
 return [...counts].map(([domain,answers])=>({domain,answers,own:isOwnDomain(domain,m.brand.domains)})).sort((a,b)=>b.answers-a.answers||a.domain.localeCompare(b.domain)).slice(0,limit);
}

// Two runs are compared only when they looked for the same thing in the same place.
export function measurementKey(m:TregMeasurement){return JSON.stringify([m.country,m.language,[...m.brand.names].sort(),[...m.brand.domains].sort()]);}
export function previousMeasurement(all:TregMeasurement[],current:TregMeasurement){
 return all.filter(m=>m.run_id!==current.run_id&&measurementKey(m)===measurementKey(current)&&Date.parse(m.finished_at)<Date.parse(current.finished_at)).sort((a,b)=>Date.parse(b.finished_at)-Date.parse(a.finished_at))[0]??null;
}

export type PairedChange={questions:number;nameBefore:number;nameAfter:number;ownBefore:number;ownAfter:number};
// Questions without the brand name that were answered in both runs, matched by exact wording.
export function pairedChange(current:TregMeasurement,previous:TregMeasurement,engine:MeasurementEngine):PairedChange{
 const answers=(m:TregMeasurement)=>{const text=new Map(m.questions.map(q=>[q.id,q.text]));return new Map(m.results.filter(r=>r.engine===engine&&r.status==='answered'&&!isBranded(text.get(r.question_id)!,m.brand.names)).map(r=>[text.get(r.question_id)!,r]));};
 const before=answers(previous),after=answers(current),shared=[...after.keys()].filter(text=>before.has(text));
 const tally=(rows:Map<string,MeasurementResult>,field:'name_mentioned'|'own_cited')=>shared.filter(text=>rows.get(text)![field]).length;
 return {questions:shared.length,nameBefore:tally(before,'name_mentioned'),nameAfter:tally(after,'name_mentioned'),ownBefore:tally(before,'own_cited'),ownAfter:tally(after,'own_cited')};
}

export function matchesBrandDomain(m:TregMeasurement,brandDomain:string){
 const host=hostname(brandDomain);
 return !!host&&m.brand.domains.some(d=>domainMatches(host,d)||domainMatches(d,host));
}
