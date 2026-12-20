# 로컬 전체 검사

클라우드 프로젝트 없이, 임시 로컬 Supabase로 설치 전체를 확인하는 방법입니다. 앱을 쓰기 위한 설치는 [설치 가이드](SETUP.md)를 따르세요.

대상 버전은 `0.1.0-beta.1`입니다. 한 팀이 직접 설치해 쓰는 베타이며, 고객별로 데이터를 나누는 서비스가 아닙니다.

## 검사 종류

| 명령 | 확인하는 것 | 필요한 것 |
|---|---|---|
| `npm test` | URL·SSRF 방어, 인증, 집계, 설정, 예약 실행의 미연결 처리, Treg 측정 스크립트와 결과 가져오기, 운영 키트 점검 | Node.js |
| `npm run typecheck`, `npm run build` | 설정이 없는 첫 설치 화면을 포함한 빌드 | Node.js |
| `npm run test:db` | 임시 PostgreSQL에 전체 마이그레이션 적용, RLS, 작업 중복 방지, 버전 관리 | `pg_config`, `initdb`, `pg_ctl`, `psql` |
| `npm run test:local` | 실제 로컬 Auth와 API로 로그인, 권한, 저장, 가상의 Treg 결과 파일 가져오기, 미연결 상태, 예약 인증 | Docker, Supabase CLI |

GitHub Actions의 `Beta installation checks`가 새 체크아웃에서 위 네 가지를 모두 실행합니다.

## Docker가 있는 컴퓨터에서 실행하기

[Supabase 로컬 개발 안내](https://supabase.com/docs/guides/local-development/cli/getting-started)에 따라 Docker와 Supabase CLI를 준비합니다. CI는 CLI 2.116.0을 씁니다. 실제로 쓰는 설치 폴더가 아니라 새 폴더에서 실행하세요.

```bash
git clone https://github.com/passeth/brand-search-os-community.git brand-search-os-local-test
cd brand-search-os-local-test
npm ci
npm test
supabase start -x realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor,mailpit
umask 077
supabase status -o env > .env.supabase.local
node scripts/prepare-local-test.mjs
npm run setup:check
npm run build
npm run typecheck
npm run start
```

서버를 켜 둔 채 같은 폴더의 다른 터미널에서 실행합니다.

```bash
npm run test:local
```

성공하면 `PASS`로 시작하는 줄이 나옵니다. AI Gateway 키나 Vercel OIDC 토큰이 설정되어 있으면 비용이 생기지 않도록 검사를 중단합니다. 이미 브랜드가 있는 DB에서도 실행하지 않습니다.

끝나면 서버를 Ctrl+C로 끄고 `supabase stop --no-backup`을 실행합니다. 테스트 DB는 지워집니다. `.env.local`과 `.env.supabase.local`에는 로컬 테스트 키가 있으니 공유하지 마세요.

## 이 검사로 알 수 없는 것

아래는 설치한 사람이 자신의 계정에서 확인해야 합니다.

- 클라우드 Supabase 프로젝트에서의 설치와 로그인
- Vercel 배포와 시간에 따른 예약 실행
- Google 승인, 속성 선택, 실제 데이터 수신
- Treg 로그인과 실제 유료 측정 (검사는 `tests/fixtures/fake-treg.mjs`라는 대역 프로그램을 씁니다)
- AI Gateway의 권한, 잔액, 실제 모델 답변

문제를 제보할 때는 Node와 OS 버전, 실패한 단계, 비밀값을 지운 오류 메시지를 GitHub Issue에 남겨 주세요. 환경 파일, 토큰, 개인정보는 첨부하지 마세요.
