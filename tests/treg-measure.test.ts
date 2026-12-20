import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendFileSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFakeTreg,prices as listPrices} from './fixtures/fake-treg.mjs';
import {parseConfig,parseQuestions} from '../lib/treg/inputs';
import {readPrice,tregEngines} from '../lib/treg/engines';
import {buildMeasurement,committed,estimate,koreanSummary,loadPrices,readJournal,runPlan,suggestedCap,type Plan,type RunOptions} from '../lib/treg/run';
import {parseMeasurement,summarizeMeasurement,type MeasurementEngine} from '../lib/measurement';
import {brandMention} from '../lib/monitoring';
import {nameMentioned} from '../lib/names';

const config=parseConfig(readFileSync('tests/fixtures/measure.config.json','utf8'));
const {questions}=parseQuestions(readFileSync('tests/fixtures/questions.md','utf8'),config.brandNames);
const folder=()=>mkdtempSync(join(tmpdir(),'treg-measure-'));
const plan=(engines:MeasurementEngine[]=config.engines,count=questions.length):Plan=>({run_id:'2030-01-31-a1b2c3',created_at:'2030-01-31T00:00:00.000Z',config:{...config,engines},questions:questions.slice(0,count)});
async function run(dir:string,p:Plan,fake:ReturnType<typeof createFakeTreg>,options:Partial<RunOptions>={}){
 return runPlan(dir,p,{capMicro:1e6,maxCalls:Infinity,workers:1,retryFailed:false,exec:fake.exec,prices:await loadPrices(fake.exec,p.config.engines),wait:async()=>{},...options});
}
const status=(m:ReturnType<typeof buildMeasurement>,question:string,engine:string)=>m.results.find(r=>r.question_id===question&&r.engine===engine)!;

test('questions come from the kit table, without blank, stopped or history rows',()=>{
 assert.deepEqual(questions.map(q=>q.id),['Q1','Q2','Q3','Q4']);
 assert.throws(()=>parseQuestions(readFileSync('operating-kit/questions.md','utf8'),['예시자전거']),/질문을 찾지 못했습니다/);
 const {warnings}=parseQuestions('| # | 질문 | 브랜드 이름 포함 |\n|---|---|---|\n| 1 | 예시자전거는 어떤가요? | 아니요 |\n| 2 | 별명바이크는 어떤가요? | 예 |',config.brandNames);
 assert.equal(warnings.length,2);
});

test('the blank kit settings are refused with instructions, and a shared host is not our domain',()=>{
 assert.throws(()=>parseConfig(readFileSync('operating-kit/measure.config.json','utf8')),/brandNames[\s\S]*ownDomains/);
 assert.throws(()=>parseConfig(JSON.stringify({brandNames:['예시자전거'],ownDomains:['https://shops.example/bike'],country:'KR',language:'ko'})),/경로가 있는 주소/);
 assert.deepEqual(config.ownDomains,['bike-repair.example']);
});

test('prices come from the catalog, include the AI Overview surcharge and reserve the documented maximum',async()=>{
 const fake=createFakeTreg(),prices=await loadPrices(fake.exec,config.engines);
 for(const engine of config.engines)assert.equal(prices[engine].callMicro,listPrices[engine]);
 assert.equal(prices.ai_overviews.reserveMicro,9200);
 assert.equal(estimate(plan(),prices),4*13061);
 assert.ok(suggestedCap(plan(),prices,3)*1e6>=estimate(plan(),prices));
 assert.equal(fake.state.calls.length,0,'Reading prices must not make a paid call');
 assert.throws(()=>readPrice('chatgpt',{endpoint:{id:tregEngines.chatgpt.tool,cost:{type:'per_result',value:1,usd:1}}}),/가격 형식이 달라져/);
});

test('a full run counts citations and names per engine and passes the import check',async()=>{
 const dir=folder(),fake=createFakeTreg();
 assert.equal((await run(dir,plan(),fake)).stopped,null);
 const m=parseMeasurement(buildMeasurement(dir,plan())),chatgpt=summarizeMeasurement(m)[0];
 assert.deepEqual(chatgpt.discovery,{answered:3,name:1,own:1});
 assert.deepEqual(chatgpt.branded,{answered:1,name:1,own:0},'Questions with the brand name are kept apart');
 assert.deepEqual(status(m,'Q1','chatgpt').own_urls,['https://www.bike-repair.example/price'],'Tracking parameters are dropped');
 assert.deepEqual(status(m,'Q2','perplexity').competitors_mentioned,['바퀴살공방']);
 assert.equal(Math.round(m.cost.charged_usd*1e6),fake.charged());
 assert.equal(fake.state.calls.length,20);
 for(const c of fake.state.calls){assert.ok(c.headers!['Idempotency-Key']);assert.ok(Number(c.headers!['X-Treg-Route-Max-Cost'])>0);assert.equal(c.headers!['Cache-Control'],'no-cache');}
 rmSync(dir,{recursive:true});
});

test('a missing AI Overview is its own result, never "not mentioned"',async()=>{
 const dir=folder(),fake=createFakeTreg();
 await run(dir,plan(['ai_overviews']),fake);
 const m=buildMeasurement(dir,plan(['ai_overviews'])),row=summarizeMeasurement(m)[0];
 assert.equal(status(m,'Q3','ai_overviews').status,'no_overview');assert.equal(status(m,'Q3','ai_overviews').name_mentioned,null);
 assert.equal(row.noOverview,1);assert.equal(row.discovery.answered,2);
 assert.match(koreanSummary(m,null),/Google AI 개요 \| 1\/2 \| 1\/2 \| 1 \| 0 \|/);
 rmSync(dir,{recursive:true});
});

test('a failed call is retried once and stays out of every denominator',async()=>{
 const dir=folder(),fake=createFakeTreg({fail:{'gemini|체인':9,'chatgpt|체인':1}}),p=plan(['chatgpt','gemini']);
 await run(dir,p,fake);
 const m=buildMeasurement(dir,p),[chatgpt,gemini]=summarizeMeasurement(m);
 assert.equal(chatgpt.discovery.answered,3,'The retry succeeded');
 assert.equal(gemini.discovery.answered,2);assert.equal(gemini.failed,1);
 assert.equal(status(m,'Q2','gemini').error,'가상 실패');assert.equal(status(m,'Q2','gemini').own_cited,null);
 const calls=fake.state.calls.length;
 await run(dir,p,fake);assert.equal(fake.state.calls.length,calls,'Resuming does not repeat a failure that was already retried');
 await run(dir,p,fake,{retryFailed:true});assert.equal(fake.state.calls.length,calls+2);
 rmSync(dir,{recursive:true});
});

test('the cap stops the run before it can be passed, and resuming pays only for what is missing',async()=>{
 const dir=folder(),fake=createFakeTreg(),cap=30000;
 const first=await run(dir,plan(),fake,{capMicro:cap,workers:3});
 assert.match(first.stopped!,/비용 상한/);assert.ok(fake.charged()<=cap);
 const partial=buildMeasurement(dir,plan()),left=partial.results.filter(r=>r.status==='not_run').length;
 assert.ok(left>0);parseMeasurement(partial);assert.match(koreanSummary(partial,first.stopped),/끝까지 실행하지 못했습니다/);
 const before=fake.state.calls.length;
 assert.equal((await run(dir,plan(),fake)).stopped,null);
 assert.equal(fake.state.calls.length-before,left);assert.equal(fake.charged(),4*13061,'Nothing was paid twice');
 assert.equal(new Set(fake.state.calls.map(c=>c.key)).size,20);
 rmSync(dir,{recursive:true});
});

test('the call limit counts every attempt',async()=>{
 const dir=folder(),fake=createFakeTreg({fail:{'chatgpt|':99}});
 const {stopped}=await run(dir,plan(),fake,{maxCalls:3});
 assert.match(stopped!,/3회/);assert.equal(fake.state.calls.length,3);
 rmSync(dir,{recursive:true});
});

test('a lost answer is fetched with the same key and is not bought twice',async()=>{
 const dir=folder(),fake=createFakeTreg({lose:{'chatgpt|비용':1}}),p=plan(['chatgpt'],1);
 await run(dir,p,fake);
 assert.deepEqual(fake.state.calls.map(c=>[c.charged,!!c.replay]),[[2000,false],[0,true]]);
 assert.equal(committed(readJournal(dir)).total,2000,'The first charge still counts towards the cap');
 assert.equal(buildMeasurement(dir,p).results[0].status,'answered');
 rmSync(dir,{recursive:true});
});

test('a run killed during a call resumes with the same key, even after a half-written journal line',async()=>{
 const dir=folder(),fake=createFakeTreg(),p=plan(['chatgpt'],1);
 await run(dir,p,fake);
 const file=join(dir,'journal.jsonl'),[start]=readFileSync(file,'utf8').split('\n');
 writeFileSync(file,start+'\n');appendFileSync(file,'{"t":"end","job":"Q1|cha');
 assert.equal(committed(readJournal(dir)).uncertain,2500,'An unknown outcome holds its maximum');
 await run(dir,p,fake);
 assert.equal(fake.charged(),2000);assert.equal(fake.state.calls.at(-1)!.replay,true);
 assert.equal(buildMeasurement(dir,p).results[0].status,'answered');
 rmSync(dir,{recursive:true});
});

test('after the key has expired an unknown call is reported, not silently bought again',async()=>{
 const dir=folder(),fake=createFakeTreg(),p=plan(['chatgpt'],1),prices=await loadPrices(fake.exec,['chatgpt']);
 writeFileSync(join(dir,'journal.jsonl'),JSON.stringify({t:'start',job:'Q1|chatgpt',attempt:1,key:'k',reserve:prices.chatgpt.reserveMicro,estimate:2000,at:'2030-01-29T00:00:00.000Z'})+'\n');
 await run(dir,p,fake,{now:()=>new Date('2030-01-31T00:00:00Z')});
 assert.equal(fake.state.calls.length,0);assert.equal(buildMeasurement(dir,p).results[0].status,'failed');
 rmSync(dir,{recursive:true});
});

test('an empty balance stops everything at once and never tops up',async()=>{
 const dir=folder(),fake=createFakeTreg({refuse:'insufficient_balance'});
 const {stopped}=await run(dir,plan(),fake);
 assert.match(stopped!,/잔액이 부족/);assert.equal(fake.state.calls.length,1);
 assert.ok(buildMeasurement(dir,plan()).results.every(r=>r.status==='not_run'));
 rmSync(dir,{recursive:true});
});

test('the script and the app count a name the same way',()=>{
 const cases:[string,string,boolean][]=[['예시자전거는 수리점입니다.','예시자전거 | Example Bikes',true],['Example Bikes는 수리점입니다.','예시자전거 | Example Bikes',true],['추천은 example bikes와 다른 곳입니다.','예시자전거 | Example Bikes',true],['Example Bikeshare는 다릅니다.','예시자전거 | Example Bikes',false]];
 for(const [text,name,expected] of cases){assert.equal(nameMentioned(text,name),expected,text);assert.equal(brandMention(text,name),expected,text);}
});

test('a name inside a link address is not a mention',async()=>{
 const dir=folder(),p=plan(['chatgpt'],1),exec=async(args:string[])=>args[1]==='call'?{stdout:JSON.stringify({result:{success:true,result:{text:'자세한 내용은 https://forum.example/Example-Bikes 를 보세요.',sources:[]}},_treg:{http_status:200,charged_micro:2000}}),stderr:''}:createFakeTreg().exec(args);
 await run(dir,{...p,config:{...p.config,brandNames:['Example-Bikes']}},{...createFakeTreg(),exec});
 assert.equal(buildMeasurement(dir,{...p,config:{...p.config,brandNames:['Example-Bikes']}}).results[0].name_mentioned,false);
 rmSync(dir,{recursive:true});
});

test('the command needs a cap, plans without paying and writes the files',()=>{
 const dir=folder(),cli=(...args:string[])=>spawnSync(process.execPath,['--import','tsx','scripts/treg-measure.ts',...args],{encoding:'utf8',env:{...process.env,TREG_BIN:join(process.cwd(),'tests/fixtures/fake-treg.mjs'),FAKE_TREG_STATE:join(dir,'state')}});
 const inputs=['--questions','tests/fixtures/questions.md','--config','tests/fixtures/measure.config.json','--out',join(dir,'out')];
 const noCap=cli(...inputs);assert.equal(noCap.status,2);assert.match(noCap.stderr,/--cap/);
 const dry=cli(...inputs,'--dry-run');assert.equal(dry.status,0,dry.stderr);assert.match(dry.stdout,/유료 호출 없음[\s\S]*합계\s+20\s+\$0\.0522/);assert.ok(!dry.stdout.includes('5000000')&&!dry.stdout.includes('$5.0000'),'The balance is not printed');
 assert.ok(!readdirSync(dir).includes('out'),'A dry run writes nothing');assert.deepEqual(readdirSync(join(dir,'state')),[],'A dry run makes no call');
 const real=cli(...inputs,'--cap','0.10','--engines','chatgpt,ai_overviews');assert.equal(real.status,0,real.stderr);
 const [name]=readdirSync(join(dir,'out')),files=readdirSync(join(dir,'out',name));
 assert.ok(files.includes('result.json')&&files.includes('summary.md')&&!files.includes('run.lock'));
 parseMeasurement(JSON.parse(readFileSync(join(dir,'out',name,'result.json'),'utf8')));
 assert.equal(cli('--out',join(dir,'out'),'--cap','0.10','--resume','../escape').status,2);
 rmSync(dir,{recursive:true});
});
