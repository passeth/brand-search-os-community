import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendFileSync,cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkKit,kitReportText} from '../lib/kit-check';

const git=(cwd:string,...args:string[])=>spawnSync('git',args,{cwd,encoding:'utf8'});
/** A throwaway repository with the blank kit copied to my-business/. */
function workspace(ignored=true){
 const root=mkdtempSync(join(tmpdir(),'kit-check-'));git(root,'init','-q');
 cpSync('operating-kit',join(root,'operating-kit'),{recursive:true});cpSync('operating-kit',join(root,'my-business'),{recursive:true});
 if(ignored)cpSync('.gitignore',join(root,'.gitignore'));
 return root;
}
const file=(root:string,name:string)=>join(root,'my-business',name);
const put=(root:string,name:string,from:string,to:string)=>{const s=readFileSync(file(root,name),'utf8');assert.ok(s.includes(from),`${name}: ${from}`);writeFileSync(file(root,name),s.replace(from,to));};
// Fictional bicycle repair shop.
function fill(root:string,questions=12,branded=2){
 put(root,'context.md','- 무엇을 파나 (한 문장):','- 무엇을 파나 (한 문장): 자전거 수리');
 put(root,'facts.md','| 1 |  |  |','| 1 | 펑크 수리 | 확인 필요 |');
 put(root,'claims.md','|  |  |  |','| 펑크 수리는 예약 없이 받습니다 | 1 | 영업시간 안 |');
 put(root,'backlog.md','| 1 |  |','| 1 | 예약 수를 표로 세기 시작 |');
 writeFileSync(file(root,'questions.md'),['| # | 질문 | 브랜드 이름 포함 | 상태 |','|---|---|---|---|',...Array.from({length:questions},(_,i)=>i<branded?`| ${i+1} | 예시자전거 ${i}번 수리는 어떤가요? | 예 | 사용 |`:`| ${i+1} | 자전거 수리 ${i}번 방법은? | 아니요 | 사용 |`)].join('\n'));
 writeFileSync(file(root,'measure.config.json'),JSON.stringify({brandNames:['예시자전거'],ownDomains:['bike-repair.example'],competitors:['바퀴살공방'],country:'KR',language:'ko'}));
 return root;
}

test('the private folder is ignored by this repository',{skip:git('.','rev-parse','--is-inside-work-tree').stdout.trim()!=='true'},()=>{
 assert.equal(git('.','check-ignore','-q','my-business/context.md').status,0);
 assert.equal(git('.','ls-files','my-business').stdout,'');
});
test('a missing folder and an untouched copy are reported with the next step',()=>{
 const root=workspace();
 assert.match(checkKit(root,'elsewhere').errors.join(),/cp -R operating-kit elsewhere/);
 const r=checkKit(root);
 assert.match(r.errors.join('\n'),/빈 양식 그대로입니다: context\.md, facts\.md, claims\.md, questions\.md, backlog\.md/);
 assert.match(r.errors.join('\n'),/brandNames/);assert.deepEqual(r.unknown,[],'Wording of the blank templates is not an open question');
 rmSync(root,{recursive:true});
});
test('a filled kit passes and lists what is still unknown',()=>{
 const root=fill(workspace()),r=checkKit(root),text=kitReportText(r);
 assert.deepEqual(r.errors,[]);assert.deepEqual(r.warnings,[]);
 assert.equal(r.unknown.length,1);assert.match(r.unknown[0],/^facts\.md \d+행: .*펑크 수리/);
 assert.match(text,/고정 질문 12개, 그중 브랜드 이름이 들어간 질문 2개\(17%\)/);assert.match(text,/Git에 올라가지 않습니다/);assert.match(text,/결과: 고칠 것이 없습니다/);
 rmSync(root,{recursive:true});
});
test('question count, brand-name share, NOW limit, settings and missing files are checked',()=>{
 const root=fill(workspace(),8,4);
 let r=checkKit(root);assert.match(r.warnings.join('\n'),/50%/);assert.match(r.warnings.join('\n'),/고정 질문이 8개입니다/);
 put(root,'backlog.md','| 2 |  |','| 2 | 두 번째 일 |');assert.deepEqual(checkKit(root).errors,[]);
 put(root,'backlog.md','| 2 | 두 번째 일 |','| 3 | 세 번째 일 |  |  |  |  |\n| 2 | 두 번째 일 |');rmSync(file(root,'log.md'));writeFileSync(file(root,'measure.config.json'),'{');
 r=checkKit(root);for(const pattern of [/NOW가 3개/,/빠진 파일: log\.md/,/올바른 JSON이 아닙니다/])assert.match(r.errors.join('\n'),pattern);
 rmSync(root,{recursive:true});
});
test('a suspected secret is located but never printed',()=>{
 const root=fill(workspace());mkdirSync(file(root,'notes'));
 // Built from pieces, so this file itself holds nothing that looks like a key.
 const values=['sb_'+'secret_'+'a1'.repeat(10),'sk-'+'proj-'+'b2'.repeat(15),'gh'+'p_'+'c3'.repeat(18),'GOC'+'SPX-'+'d4'.repeat(8),'비밀번호: '+'e5'.repeat(6)];
 writeFileSync(file(root,'notes/today.md'),values.join('\n')+'\n비밀번호: 확인 필요\n토큰은 사람이 관리합니다\n');
 const r=checkKit(root),text=kitReportText(r);
 assert.equal(r.errors.length,values.length);for(const v of values)assert.ok(!text.includes(v.slice(-10)));assert.match(text,/notes\/today\.md 1행: Supabase secret 키/);
 rmSync(root,{recursive:true});
});
test('a folder that Git would upload is an error',()=>{
 const open=fill(workspace(false));assert.match(checkKit(open).errors.join(),/\.gitignore에 my-business\//);
 const tracked=fill(workspace());git(tracked,'add','-f','my-business/context.md');assert.match(checkKit(tracked).errors.join(),/이미 Git에 들어 있습니다\(1개\)/);
 for(const root of [open,tracked])rmSync(root,{recursive:true});
});
test('the command exits with 1 until the kit is ready, without network or keys',()=>{
 const root=workspace();appendFileSync(join(root,'.gitignore'),'\n');
 const run=()=>spawnSync(process.execPath,['--import',import.meta.resolve('tsx'),join(process.cwd(),'scripts/check-kit.ts')],{cwd:root,encoding:'utf8',env:{PATH:process.env.PATH} as unknown as NodeJS.ProcessEnv});
 const blank=run();assert.equal(blank.status,1,blank.stderr);assert.match(blank.stdout,/결과: 고칠 것/);
 fill(root);assert.equal(run().status,0);
 rmSync(root,{recursive:true});
});
