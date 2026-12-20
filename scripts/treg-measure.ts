// Asks the fixed questions through the treg CLI and writes result.json for the app to import.
// Runs without the app, a database or any key of this project. See docs/SETUP.md.
import {execFile} from 'node:child_process';
import {closeSync,existsSync,mkdirSync,openSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {isBranded,measurementEngines,parseMeasurement} from '../lib/measurement';
import {parseConfig,parseQuestions} from '../lib/treg/inputs';
import {buildMeasurement,committed,estimate,formatUsd,koreanSummary,loadPrices,readJournal,runPlan,suggestedCap,type Exec,type Plan} from '../lib/treg/run';

const help=`Treg로 고정 질문을 측정합니다.

  npm run measure -- --dry-run            호출 수와 예상 비용만 봅니다. 유료 호출이 없습니다
  npm run measure -- --cap 0.20           실제로 측정합니다. 0.20달러를 넘기 전에 멈춥니다
  npm run measure -- --cap 0.20 --resume <폴더 이름>   멈춘 측정을 이어서 합니다

  --questions <파일>   기본값 my-operating-kit/questions.md
  --config <파일>      기본값 my-operating-kit/measure.config.json
  --engines <목록>     쉼표로 구분한 엔진만 측정합니다 (예: chatgpt,gemini)
  --max-calls <수>     유료 호출 수의 상한. 다시 시도한 호출도 셉니다
  --retry-failed       이어서 할 때 실패한 항목을 한 번 더 시도합니다
  --out <폴더>         결과를 둘 곳. 기본값 treg-results`;
const workers=3,binary=process.env.TREG_BIN||'treg';
class UserError extends Error{}

const exec:Exec=(args,input)=>new Promise(resolve=>{
 const child=execFile(binary,args,{timeout:420000,maxBuffer:64*1024*1024,encoding:'utf8'},(error,stdout,stderr)=>resolve({stdout,stderr,missing:(error as NodeJS.ErrnoException|null)?.code==='ENOENT'}));
 child.stdin?.on('error',()=>{});
 child.stdin?.end(input??'');
});
const read=(path:string,what:string)=>{
 if(!existsSync(path))throw new UserError(`${what}을(를) 찾지 못했습니다: ${path}\n운영 키트를 먼저 복사하세요: cp -R operating-kit my-operating-kit`);
 return readFileSync(path,'utf8');
};
const number=(value:string|undefined,name:string,integer=false)=>{
 if(value===undefined)return null;
 const n=Number(value);
 if(!Number.isFinite(n)||n<=0||integer&&!Number.isInteger(n))throw new UserError(`${name}에는 0보다 큰 ${integer?'정수':'숫자'}를 쓰세요.`);
 return n;
};
// The balance itself is never printed, so a screenshot of this output is safe to share.
async function balance(){try{const v=JSON.parse((await exec(['--json','balance'])).stdout);return typeof v.balance_micro==='number'?v.balance_micro as number:null;}catch{return null;}}

async function main(){
 let values;
 try{values=parseArgs({options:{'dry-run':{type:'boolean'},cap:{type:'string'},resume:{type:'string'},questions:{type:'string'},config:{type:'string'},engines:{type:'string'},'max-calls':{type:'string'},'retry-failed':{type:'boolean'},out:{type:'string'},help:{type:'boolean',short:'h'}}}).values;}
 catch(e){throw new UserError(`${e instanceof Error?e.message:''}\n\n${help}`);}
 if(values.help){console.log(help);return;}
 const cap=number(values.cap,'--cap'),maxCalls=number(values['max-calls'],'--max-calls',true)??Infinity,out=values.out??'treg-results';
 if(!values['dry-run']&&cap===null)throw new UserError('실제 측정에는 --cap으로 쓸 수 있는 최대 금액(달러)을 정해야 합니다.\n먼저 비용을 확인하세요: npm run measure -- --dry-run');

 let plan:Plan,folder:string,warnings:string[]=[];
 if(values.resume){
  if(!/^[a-z0-9-]{8,64}$/.test(values.resume))throw new UserError('--resume에는 결과 폴더의 이름만 쓰세요. 예: 2030-01-31-a1b2c3');
  if(values.questions||values.config||values.engines)throw new UserError('이어서 할 때는 처음 정한 질문과 설정을 그대로 씁니다. --questions, --config, --engines를 빼고 실행하세요.');
  folder=join(out,values.resume);plan=JSON.parse(read(join(folder,'plan.json'),'이어서 할 측정'));
 }else{
  const config=parseConfig(read(values.config??'my-operating-kit/measure.config.json','설정 파일'));
  if(values.engines)config.engines=parseConfig(JSON.stringify({...config,engines:values.engines.split(',')})).engines;
  const parsed=parseQuestions(read(values.questions??'my-operating-kit/questions.md','질문 파일'),config.brandNames);warnings=parsed.warnings;
  const now=new Date();
  plan={run_id:`${now.toLocaleDateString('sv-SE')}-${randomBytes(3).toString('hex')}`,created_at:now.toISOString(),config,questions:parsed.questions};folder=join(out,plan.run_id);
 }
 const {config,questions}=plan,prices=await loadPrices(exec,config.engines),total=estimate(plan,prices),branded=questions.filter(q=>isBranded(q.text,config.brandNames)).length;
 for(const w of warnings)console.log('확인: '+w);
 const funds=await balance(),needed=Math.min(total,cap===null?Infinity:cap*1e6);

 if(values['dry-run']){
  const wide=(s:string)=>[...s].reduce((n,c)=>n+(/[ᄀ-ᇿ\u3000-\u9fff가-힯]/.test(c)?2:1),0),cell=(s:string,n:number)=>s+' '.repeat(Math.max(1,n-wide(s)));
  console.log(`\nTreg 측정 계획 (dry-run: 유료 호출 없음)\n질문 ${questions.length}개(브랜드 이름 포함 ${branded}개) × 엔진 ${config.engines.length}개 · 국가 ${config.country} · 언어 ${config.language}\n`);
  console.log(cell('엔진',26)+cell('호출',8)+cell('1회 가격',12)+'예상 비용');
  for(const e of config.engines)console.log(cell(measurementEngines[e].label,26)+cell(String(questions.length),8)+cell(formatUsd(prices[e].callMicro),12)+formatUsd(prices[e].callMicro*questions.length));
  console.log(cell('합계',26)+cell(String(questions.length*config.engines.length),8)+cell('',12)+formatUsd(total));
  console.log(`\n가격은 방금 Treg 카탈로그에서 읽었습니다(${new Date().toLocaleString('ko-KR')}). 실패한 호출은 한 번 다시 시도하므로 호출 수가 늘 수 있습니다.`);
  console.log(funds===null?'잔액은 확인하지 못했습니다. 로그인하지 않아도 이 계획은 볼 수 있습니다.':funds>=total?'잔액은 예상 비용보다 많습니다.':'잔액이 예상 비용보다 적습니다. 이 스크립트는 충전하지 않습니다.');
  console.log(`\n실제로 측정하려면: npm run measure -- --cap ${suggestedCap(plan,prices,workers).toFixed(2)}`);
  return;
 }

 if(funds!==null&&funds<needed)throw new UserError('Treg 잔액이 예상 비용보다 적어 시작하지 않았습니다. 이 스크립트는 충전하지 않습니다.');
 mkdirSync(folder,{recursive:true});
 const lock=join(folder,'run.lock');
 if(existsSync(lock)){
  const pid=Number(readFileSync(lock,'utf8'));let alive=false;try{process.kill(pid,0);alive=true;}catch(e){alive=(e as NodeJS.ErrnoException).code==='EPERM';}
  if(alive)throw new UserError('같은 측정이 다른 창에서 실행 중입니다.');
  rmSync(lock);
 }
 const handle=openSync(lock,'wx');writeFileSync(handle,String(process.pid));closeSync(handle);
 const signal={stopped:false};
 process.on('SIGINT',()=>{if(signal.stopped)process.exit(130);signal.stopped=true;console.log('\n멈추는 중입니다. 진행 중인 호출만 정리합니다.');});
 try{
  if(!values.resume)writeFileSync(join(folder,'plan.json'),JSON.stringify(plan,null,1));
  console.log(`측정을 시작합니다: ${folder} · 예상 ${formatUsd(total)} · 상한 $${cap!.toFixed(2)}`);
  const {stopped}=await runPlan(folder,plan,{capMicro:Math.floor(cap!*1e6),maxCalls,workers,retryFailed:!!values['retry-failed'],exec,prices,log:line=>console.log(line),signal});
  const measurement=buildMeasurement(folder,plan),summary=koreanSummary(measurement,stopped),asked=measurement.results.some(r=>r.status!=='not_run');
  writeFileSync(join(folder,'summary.md'),summary);
  if(asked){parseMeasurement(measurement);writeFileSync(join(folder,'result.json'),JSON.stringify(measurement,null,1)+'\n');}
  console.log('\n'+summary);
  const pending=measurement.results.filter(r=>r.status==='not_run').length+readJournal(folder).filter((e,_,all)=>e.t==='start'&&!all.some(x=>x.t==='end'&&x.job===e.job&&x.attempt===e.attempt)).length;
  if(asked)console.log(`앱에 올릴 파일: ${join(folder,'result.json')}`);
  if(stopped||pending)console.log(`이어서 하려면(24시간 안): npm run measure -- --cap <금액> --resume ${plan.run_id}`);
  if(stopped&&!asked)process.exitCode=1;
  if(committed(readJournal(folder)).total>cap!*1e6)throw new Error('지출이 상한을 넘었습니다. Treg 사용 내역을 확인하세요.');
 }finally{rmSync(lock,{force:true});}
}
main().catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exitCode=e instanceof UserError?2:1;});
