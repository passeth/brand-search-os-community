// What each engine is asked through Treg and how its answer is read. Response shapes follow the public
// Treg catalog examples and the providers' documentation.
import type {MeasurementEngine} from '../measurement';

export type Market={country:string;language:string};
export type Answer={status:'answered';text:string;urls:string[]}|{status:'no_overview'}|{status:'failed';error:string};
type Dict=Record<string,unknown>;
const object=(v:unknown):Dict=>v&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const text=(v:unknown)=>typeof v==='string'?v:'';

type Engine={tool:string;extraCredits:number;variable:boolean;body:(question:string,market:Market)=>unknown;read:(result:unknown)=>Answer};

function sourceUrls(block:Dict){
 return [...array(block.sources),...array(block.citationPills)].map(s=>text(object(s).url)).filter(u=>/^https?:\/\//.test(u));
}
function readScreen(block:Dict,empty:string):Answer{
 const answer=text(block.text)||text(block.markdown);
 return answer.trim()?{status:'answered',text:answer,urls:sourceUrls(block)}:{status:'failed',error:empty};
}
function screenResult(result:unknown):{block:Dict}|{error:string}{
 const root=object(result);
 if(root.success!==true)return {error:errorText(result)||'답변 수집에 실패했습니다.'};
 return root.result&&typeof root.result==='object'?{block:object(root.result)}:{error:'응답에 결과가 없습니다.'};
}
const screen=(result:unknown):Answer=>{const r=screenResult(result);return 'error' in r?{status:'failed',error:r.error}:readScreen(r.block,'빈 답변이 돌아왔습니다.');};

export const tregEngines:Record<MeasurementEngine,Engine>={
 chatgpt:{tool:'cloro.ai-search.chatgpt.scrape',extraCredits:0,variable:false,body:(prompt,m)=>({prompt,country:m.country}),read:screen},
 gemini:{tool:'cloro.ai-search.gemini.scrape',extraCredits:0,variable:false,body:(prompt,m)=>({prompt,country:m.country}),read:screen},
 ai_mode:{tool:'cloro.google.serp.ai_mode',extraCredits:0,variable:false,body:(prompt,m)=>({prompt,gl:m.country,hl:m.language}),read:screen},
 // include.aioverview adds 2 credits to the base price and is charged even when Google shows no overview.
 ai_overviews:{tool:'cloro.google.serp.organic',extraCredits:2,variable:false,
  body:(query,m)=>({query,gl:m.country,hl:m.language,pages:1,include:{aioverview:{markdown:false}}}),
  read:result=>{
   const r=screenResult(result);
   if('error' in r)return {status:'failed',error:r.error};
   // The provider leaves the key out when Google shows no AI Overview. That is an observation, not an error.
   if(r.block.aioverview===undefined||r.block.aioverview===null)return {status:'no_overview'};
   return readScreen(object(r.block.aioverview),'AI 개요 내용을 읽지 못했습니다.');
  }},
 // Perplexity's own API model, not the consumer site. Billed by tokens, so the output length is limited.
 perplexity:{tool:'dataforseo.ai-optimization-perplexity-llm-responses-live',extraCredits:0,variable:true,
  body:(user_prompt,m)=>[{user_prompt,model_name:'sonar',max_output_tokens:2048,web_search_country_iso_code:m.country}],
  read:result=>{
   const task=object(array(object(result).tasks)[0]);
   if(task.status_code!==20000)return {status:'failed',error:text(task.status_message)||errorText(result)||'답변 수집에 실패했습니다.'};
   const sections=array(object(array(task.result)[0]).items).flatMap(i=>array(object(i).sections)).map(object);
   const answer=sections.map(s=>text(s.text)).join('\n');
   const urls=sections.flatMap(s=>array(s.annotations)).map(a=>text(object(a).url)).filter(u=>/^https?:\/\//.test(u));
   return answer.trim()?{status:'answered',text:answer,urls}:{status:'failed',error:'빈 답변이 돌아왔습니다.'};
  }},
};

export function errorCode(result:unknown):string{
 const root=object(result);
 for(const value of [object(root.detail).error,object(root.error).code,root.error,root.code])if(typeof value==='string')return value.slice(0,80);
 return '';
}
export function errorText(result:unknown):string{
 if(typeof result==='string')return result.slice(0,200);
 const root=object(result);
 for(const value of [object(root.error).message,object(root.detail).message,root.message,root.error_description,root.detail,root.error])if(typeof value==='string'&&value.trim())return value.replace(/\s+/g,' ').trim().slice(0,200);
 return '';
}

export type Price={callMicro:number;reserveMicro:number};
// Reads `treg --json catalog get <tool>`. Anything unexpected is an error: guessing a price is worse than stopping.
export function readPrice(engine:MeasurementEngine,catalog:unknown):Price{
 const {tool,extraCredits,variable}=tregEngines[engine],endpoint=object(object(catalog).endpoint),cost=object(endpoint.cost);
 if(endpoint.id!==tool)throw new Error(`${tool}: 카탈로그에서 찾지 못했습니다.`);
 const usd=cost.usd,value=cost.value;
 if(typeof usd!=='number'||!(usd>0)||typeof value!=='number'||!(value>0)||(cost.type!=='per_success'&&cost.type!=='per_call')||(cost.unit!==undefined&&cost.unit!=='call')||cost.varies===true)throw new Error(`${tool}: 카탈로그의 가격 형식이 달라져 비용을 계산할 수 없습니다.`);
 const credits=cost.currency==='credit';
 if(extraCredits&&!credits)throw new Error(`${tool}: 카탈로그의 가격 형식이 달라져 비용을 계산할 수 없습니다.`);
 const unit=usd/value,call=credits?unit*(value+extraCredits):usd,worst=credits&&typeof cost.worst_case==='number'?unit*cost.worst_case:0;
 // What we set aside before a call: the provider's documented maximum, or a margin over the list price.
 const reserve=Math.max(call*(variable?2:1.25),worst);
 return {callMicro:Math.round(call*1e6),reserveMicro:Math.ceil(reserve*1e6)};
}
