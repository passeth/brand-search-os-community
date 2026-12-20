// Checks the filled-in operating kit. No network, no keys. It never prints a suspected secret.
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,relative} from 'node:path';
import {isBranded} from './measurement';
import {parseConfig,parseQuestions,type MeasureConfig} from './treg/inputs';

export type KitReport={errors:string[];warnings:string[];notes:string[];unknown:string[]};
export const kitFiles=['progress.md','context.md','facts.md','claims.md','questions.md','backlog.md','log.md','learnings.md','measure.config.json','prompts/daily.md','prompts/weekly.md','prompts/monthly.md'];
const mustBeFilled=['context.md','facts.md','claims.md','questions.md','backlog.md'];
const secretKinds:[string,RegExp][]=[
 ['개인키',/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
 ['Supabase secret 키',/\bsb_secret_[A-Za-z0-9_-]{8,}/],
 ['JWT 형식의 키',/\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
 ['API 키',/\b(?:sk|rk|pk)[-_](?:live[-_]|test[-_]|ant[-_]|proj[-_])?[A-Za-z0-9_-]{20,}/],
 ['Google 키',/\b(?:AIza[A-Za-z0-9_-]{30,}|GOCSPX-[A-Za-z0-9_-]{10,}|ya29\.[A-Za-z0-9_-]{20,})/],
 ['GitHub 토큰',/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
 ['AWS 키',/\bAKIA[A-Z0-9]{16}\b/],
 ['Slack 토큰',/\bxox[abposr]-[A-Za-z0-9-]{10,}/],
 ['비밀번호로 보이는 값',/(?:비밀번호|패스워드|password|passwd|secret|token|api[_ -]?key)["'`]?\s*[:=]\s*["'`]?(?!확인|없음|미정|별도|사람|직접)[^\s"'`|,]{8,}/i],
];
const listFiles=(dir:string):string[]=>readdirSync(dir).flatMap(name=>{const path=join(dir,name);return statSync(path).isDirectory()?name==='.git'?[]:listFiles(path):[path];});
const same=(a:string,b:string)=>existsSync(b)&&readFileSync(a,'utf8').trim()===readFileSync(b,'utf8').trim();

export function checkKit(root:string,folder='my-business',template='operating-kit'):KitReport{
 const report:KitReport={errors:[],warnings:[],notes:[],unknown:[]},{errors,warnings,notes}=report,dir=join(root,folder);
 if(!existsSync(dir)){errors.push(`${folder}/ 폴더가 없습니다. 먼저 복사하세요: cp -R ${template} ${folder}`);return report;}
 const has=(name:string)=>existsSync(join(dir,name)),text=(name:string)=>readFileSync(join(dir,name),'utf8');
 const missing=kitFiles.filter(f=>!has(f));
 if(missing.length)errors.push(`빠진 파일: ${missing.join(', ')}. ${template}/에서 같은 이름의 파일을 복사하세요.`);else notes.push(`필요한 파일 ${kitFiles.length}개가 모두 있습니다.`);
 const blank=mustBeFilled.filter(f=>has(f)&&same(join(dir,f),join(root,template,f)));
 if(blank.length)errors.push(`아직 빈 양식 그대로입니다: ${blank.join(', ')}`);

 let config:MeasureConfig|null=null;
 if(has('measure.config.json'))try{
  config=parseConfig(text('measure.config.json'));
  notes.push(`측정 설정을 읽었습니다. 이름 ${config.brandNames.join(', ')} · 도메인 ${config.ownDomains.join(', ')} · 비교 브랜드 ${config.competitors.length}곳 · ${config.country}/${config.language}`);
  if(!config.competitors.length)warnings.push('measure.config.json에 비교 브랜드가 없습니다. 없는 것이 맞다면 그대로 두세요.');
 }catch(e){errors.push('measure.config.json: '+(e as Error).message);}

 if(has('questions.md'))try{
  const {questions,warnings:labels}=parseQuestions(text('questions.md'),config?.brandNames??[]);
  if(config){
   const branded=questions.filter(q=>isBranded(q.text,config.brandNames)).length,share=Math.round(branded/questions.length*100);
   notes.push(`고정 질문 ${questions.length}개, 그중 브랜드 이름이 들어간 질문 ${branded}개(${share}%).`);
   if(share>30)warnings.push(`브랜드 이름이 들어간 질문이 ${share}%입니다. 이름을 넣으면 이름이 나오는 것이 당연하므로 30% 아래로 줄이세요.`);
   if(branded===questions.length)errors.push('브랜드 이름이 없는 질문이 하나도 없습니다.');
   warnings.push(...labels);
  }else notes.push(`고정 질문 ${questions.length}개. 측정 설정을 고치면 브랜드 이름 비율도 확인합니다.`);
  if(questions.length<10||questions.length>20)warnings.push(`고정 질문이 ${questions.length}개입니다. 10~20개를 권합니다.`);
 }catch(e){errors.push('questions.md: '+(e as Error).message);}

 if(has('backlog.md')){
  const section=text('backlog.md').split(/^## /m).find(s=>s.startsWith('NOW'))??'',now=section.split('\n').filter(l=>/^\|\s*\d+\s*\|\s*[^|\s]/.test(l)).length;
  if(now>2)errors.push(`backlog.md의 NOW가 ${now}개입니다. 최대 2개로 줄이세요.`);
 }

 for(const path of listFiles(dir)){
  const name=relative(dir,path).replaceAll('\\','/');
  if(statSync(path).size>2*1024*1024){warnings.push(`${name}: 2MB보다 커서 내용을 검사하지 않았습니다.`);continue;}
  const original=new Set(existsSync(join(root,template,name))?readFileSync(join(root,template,name),'utf8').split(/\r?\n/):[]);
  readFileSync(path,'utf8').split(/\r?\n/).forEach((line,i)=>{
   for(const [kind,pattern] of secretKinds)if(pattern.test(line)){errors.push(`${name} ${i+1}행: ${kind}처럼 보입니다. 파일에서 지우고, 실제 키라면 새로 발급하세요.`);break;}
   // The blank templates and prompts mention the marker as an instruction; those are not open questions.
   if(/확인 필요/.test(line)&&!original.has(line)&&/\.(md|json)$/.test(name)&&!/^(?:prompts|drafts|answers)\//.test(name))report.unknown.push(`${name} ${i+1}행: ${line.replace(/[|*`]/g,' ').replace(/\s+/g,' ').trim().slice(0,90)}`);
  });
 }

 const git=(...args:string[])=>spawnSync('git',args,{cwd:root,encoding:'utf8'});
 if(git('rev-parse','--is-inside-work-tree').stdout?.trim()!=='true')warnings.push('Git 저장소가 아니라서 비공개 폴더가 제외되는지 확인하지 못했습니다.');
 else{
  const tracked=git('ls-files','--',folder).stdout.trim(),ignored=git('check-ignore','-q',join(folder,'context.md')).status===0;
  if(tracked)errors.push(`${folder}/의 파일이 이미 Git에 들어 있습니다(${tracked.split('\n').length}개). 아직 올리지 않았다면 git rm -r --cached ${folder} 로 빼세요. 이미 올렸다면 기록에도 남아 있습니다.`);
  else if(!ignored)errors.push(`${folder}/가 Git에서 제외되지 않습니다. .gitignore에 ${folder}/ 한 줄을 추가하세요.`);
  else notes.push(`${folder}/는 Git에 올라가지 않습니다. 대신 자동으로 백업되지도 않습니다.`);
 }
 return report;
}

export function kitReportText(report:KitReport,folder='my-business'){
 const lines=[`운영 키트 점검: ${folder}/`,''];
 for(const n of report.notes)lines.push('[좋음] '+n);
 for(const w of report.warnings)lines.push('[확인] '+w);
 for(const e of report.errors)lines.push('[고침] '+e);
 if(report.unknown.length)lines.push('',`"확인 필요"로 남은 곳 ${report.unknown.length}곳`,...report.unknown.slice(0,30).map(u=>'- '+u),...(report.unknown.length>30?[`- 그 밖에 ${report.unknown.length-30}곳`]:[]));
 lines.push('',report.errors.length?`결과: 고칠 것 ${report.errors.length}가지가 있습니다.`:`결과: 고칠 것이 없습니다.${report.warnings.length?` 확인할 것은 ${report.warnings.length}가지입니다.`:''}${report.unknown.length?' "확인 필요"는 답을 알게 되면 채우세요.':''}`,'이 점검은 형식만 봅니다. 사실이 맞는지, 표현을 써도 되는지는 사람이 확인해야 합니다.');
 return lines.join('\n');
}
