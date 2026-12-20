// The app's first diagnosis without the app: same code, no account, no database.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {auditSite} from '../lib/crawl';

const help=`공개 사이트를 앱과 같은 기준으로 한 번 진단합니다. 계정과 데이터베이스가 필요 없습니다.

  npm run diagnose -- https://www.example.com
  npm run diagnose -- https://www.example.com --out my-business/exports   결과 파일도 저장합니다`;
async function main(){
 const {values,positionals}=parseArgs({allowPositionals:true,options:{out:{type:'string'},help:{type:'boolean',short:'h'}}});
 if(values.help||positionals.length!==1){console.log(help);process.exitCode=values.help?0:2;return;}
 const raw=positionals[0],report=await auditSite(raw.includes('://')?raw:'https://'+raw);
 const failed=new Map<string,{name:string;action:string;priority:string;category:string;pages:string[]}>();
 for(const page of report.pages)for(const c of page.checks)if(!c.passed){const row=failed.get(c.id)??{name:c.name,action:c.action,priority:c.priority,category:c.category,pages:[]};row.pages.push(new URL(page.url).pathname);failed.set(c.id,row);}
 console.log(`\n진단 결과: ${report.pages[0].url}\n검사한 페이지 ${report.pages.length}개 · SEO ${report.seo}점 · AEO ${report.aeo}점\n점수는 자체 점검표이며 검색 순위나 AI 노출이 아닙니다.\n`);
 for(const p of report.pages)console.log(`- ${p.url} · 통과 ${p.checks.filter(c=>c.passed).length}/${p.checks.length}`);
 console.log(`\nrobots.txt: ${report.robots}\nsitemap.xml: ${report.sitemap}\n\n고칠 것 ${failed.size}가지 (급한 순서)`);
 for(const f of [...failed.values()].sort((a,b)=>a.priority.localeCompare(b.priority)))console.log(`- [${f.priority}] ${f.name} (${f.pages.join(', ')})\n    ${f.action}`);
 for(const e of report.errors)console.log(`읽지 못함: ${e.url} · ${e.message}`);
 console.log('\n한계: '+report.limitations.join(' '));
 if(values.out){mkdirSync(values.out,{recursive:true});const file=join(values.out,`audit-${report.startedAt.slice(0,19).replace(/[:T]/g,'-')}.json`);writeFileSync(file,JSON.stringify({created_at:report.startedAt,seo_score:report.seo,aeo_score:report.aeo,report},null,2)+'\n');console.log('저장: '+file);}
}
main().catch(e=>{console.error('진단하지 못했습니다: '+(e instanceof Error?e.message:String(e)));process.exitCode=1;});
