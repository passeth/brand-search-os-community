import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
// Local file only. Joins every migration in filename order so a new project needs a single paste.
const dir='supabase/migrations',out='supabase-install.sql';
const files=readdirSync(dir).filter(f=>f.endsWith('.sql')).sort();
if(!files.length)throw new Error('supabase/migrations 폴더를 찾지 못했습니다. 저장소 폴더에서 실행하세요.');
const body=files.map(f=>`-- ${f}\n${readFileSync(`${dir}/${f}`,'utf8').trimEnd()}\n`).join('\n');
// One transaction: a failure leaves the new project empty instead of half installed.
writeFileSync(out,`-- 새 Supabase 프로젝트에 한 번만 실행하세요. 이미 설치한 DB에는 실행하지 않습니다.\nbegin;\n\n${body}\ncommit;\n`);
console.log(`${out} 파일을 만들었습니다 (마이그레이션 ${files.length}개, 순서대로 합침).`);
console.log('새 Supabase 프로젝트의 SQL Editor에 전체 내용을 붙여넣고 한 번만 실행하세요.');
console.log('이미 설치한 DB를 업데이트할 때는 이 파일 대신 아직 적용하지 않은 마이그레이션만 실행하세요.');
