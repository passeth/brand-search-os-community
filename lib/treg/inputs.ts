// Reads the fixed questions and settings an owner keeps in my-operating-kit/.
import {hostname} from '../grounding';
import {engineOrder,isBranded,maxQuestions,measurementEngines,type MeasurementEngine} from '../measurement';
import {entityAliases} from '../names';

export type MeasureConfig={brandNames:string[];ownDomains:string[];competitors:string[];country:string;language:string;engines:MeasurementEngine[]};
export type Question={id:string;text:string};

export function parseConfig(raw:string):MeasureConfig{
 let value:Record<string,unknown>;
 try{value=JSON.parse(raw.replace(/^\uFEFF/,''));}catch{throw new Error('설정 파일이 올바른 JSON이 아닙니다. 쉼표와 따옴표를 확인하세요.');}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('설정 파일의 형식이 올바르지 않습니다.');
 const problems:string[]=[];
 const strings=(key:string,max:number)=>{const v=value[key]??[];if(!Array.isArray(v)||!v.every(x=>typeof x==='string')){problems.push(`${key}: ["값", "값"] 형식으로 쓰세요.`);return [];}const items=[...new Set((v as string[]).map(x=>x.trim()).filter(Boolean))];if(items.length>max)problems.push(`${key}: 최대 ${max}개입니다.`);return items;};
 const brandNames=strings('brandNames',10),competitors=strings('competitors',10),domains=strings('ownDomains',20),engines=strings('engines',engineOrder.length);
 if(!brandNames.length)problems.push('brandNames: 우리 브랜드 이름을 하나 이상 적으세요. 한글과 영문 표기를 모두 적는 것이 좋습니다.');
 for(const name of [...brandNames,...competitors])if(!entityAliases(name).length||name.length>200)problems.push(`"${name.slice(0,30)}": 이름은 두 글자 이상이어야 합니다.`);
 // A shared host such as smartstore.example/ourshop would count every shop on it as ours.
 const hasPath=(d:string)=>{try{return new URL(d.includes('://')?d:'https://'+d).pathname!=='/';}catch{return false;}};
 for(const d of domains)if(hasPath(d))problems.push(`ownDomains: "${d.slice(0,60)}"처럼 경로가 있는 주소는 구분해 셀 수 없습니다. 우리만 쓰는 도메인을 적으세요.`);
 const ownDomains=[...new Set(domains.map(hostname))];
 if(!ownDomains.length||!ownDomains.every(h=>/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(h)))problems.push('ownDomains: www.example.com 같은 우리 사이트 주소를 하나 이상 적으세요.');
 const country=typeof value.country==='string'?value.country.trim().toUpperCase():'',language=typeof value.language==='string'?value.language.trim().toLowerCase():'';
 if(!/^[A-Z]{2}$/.test(country))problems.push('country: KR 같은 두 글자 국가 코드를 적으세요.');
 if(!/^[a-z]{2}$/.test(language))problems.push('language: ko 같은 두 글자 언어 코드를 적으세요.');
 const unknown=engines.filter(e=>!Object.hasOwn(measurementEngines,e));
 if(unknown.length)problems.push(`engines: ${unknown.join(', ')}은(는) 없는 엔진입니다. 쓸 수 있는 값은 ${engineOrder.join(', ')}입니다.`);
 if(problems.length)throw new Error('설정을 고쳐 주세요.\n- '+problems.join('\n- '));
 return {brandNames,ownDomains,competitors,country,language,engines:engines.length?engineOrder.filter(e=>engines.includes(e)):[...engineOrder]};
}

const cells=(line:string)=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(c=>c.replace(/\\\|/g,'|').trim());
// Reads the question table in questions.md. Blank rows and rows marked 중단 are skipped.
export function parseQuestions(markdown:string,brandNames:string[]):{questions:Question[];warnings:string[]}{
 const questions:Question[]=[],warnings:string[]=[];let header:string[]|null=null;
 for(const line of markdown.replace(/^\uFEFF/,'').split(/\r?\n/)){
  if(!line.trim().startsWith('|')){if(questions.length)break;header=null;continue;}
  const row=cells(line);
  if(!header){if(row[0]==='#'&&row[1]?.startsWith('질문'))header=row;continue;}
  if(!/^\d{1,3}$/.test(row[0])||!row[1])continue;
  const column=(name:string)=>{const i=header!.findIndex(h=>h.startsWith(name));return i<0?'':row[i]??'';};
  if(column('상태').startsWith('중단'))continue;
  const id='Q'+Number(row[0]),text=row[1];
  if(questions.some(q=>q.id===id||q.text===text))throw new Error(`${id}: 질문 번호나 문장이 중복되어 있습니다.`);
  if(text.length>500)throw new Error(`${id}: 질문은 500자까지 물을 수 있습니다.`);
  const marked=column('브랜드 이름 포함').startsWith('예'),found=isBranded(text,brandNames);
  if(marked&&!found)warnings.push(`${id}: 브랜드 이름이 들어간 질문으로 표시했지만 설정의 brandNames가 문장에 없습니다. 쓰는 이름을 brandNames에 추가하세요.`);
  if(!marked&&found)warnings.push(`${id}: 문장에 브랜드 이름이 있어 "브랜드 이름 포함" 질문으로 따로 셉니다.`);
  questions.push({id,text});
 }
 if(!questions.length)throw new Error('질문을 찾지 못했습니다. questions.md의 질문 표를 채우세요.');
 if(questions.length>maxQuestions)throw new Error(`질문은 최대 ${maxQuestions}개입니다.`);
 return {questions,warnings};
}
