# 에이전트용 작업 절차

이 문서는 **코드를 고치거나 설치를 유지보수하는** 에이전트를 위한 것입니다. 처음 설정하거나 설치해 달라는 요청은 [AGENT-SETUP.md](../AGENT-SETUP.md)를 따릅니다. 범위, 질문, 승인, 진행 기록의 기준은 그 파일 하나입니다.

## 설치를 다룰 때 지킬 것

- 도구 주소(`APP_URL`)와 분석 대상(`seo_brands.domain`)은 다릅니다.
- 로컬 AGENTS.md, Git 상태, 원격 저장소를 먼저 확인합니다. 다른 설치의 `.env.local`이나 `.vercel`을 복사하지 않습니다.
- 새 DB에는 `npm run setup:sql`로 만든 파일을 한 번 적용합니다. 기존 DB라면 적용 이력을 먼저 확인하고, 빠진 마이그레이션만 적용하며, 초기화하지 않습니다.
- `npm run setup:check`의 성공은 값의 형식이 맞다는 뜻입니다. 로그인과 빈 브랜드 화면을 실제로 확인합니다.
- 인증 성공, 데이터 조회 성공, 실제 방문 수신, 예약 실행은 각각 따로 확인하고 보고합니다. 아직 일어나지 않은 예약 실행을 완료로 쓰지 않습니다.
- 연결하지 않은 선택 기능은 오류가 아니라 "선택 안 함"으로 보고합니다.

## 회사 정보와 기록

- 회사 내용은 Git에서 제외된 `my-business/`에만 씁니다. `operating-kit/`은 빈 양식으로 둡니다.
- `npm run kit:check`는 빠진 파일, 남은 "확인 필요", 질문, 측정 설정, 비밀키로 보이는 값을 점검합니다. 네트워크와 키가 필요 없습니다.
- 이 버전에는 에이전트가 앱에 기록을 쓰는 API나 토큰이 없습니다. 팀원의 비밀번호나 service role 키로 우회하지 마세요. 붙여넣을 내용이나 `result.json`을 준비해 사람에게 건네면 됩니다.
- `npm run measure`의 실제 실행은 돈이 듭니다. 사람이 금액을 승인한 뒤에만 `--cap`과 함께 한 번 실행합니다. `--dry-run`은 자유롭게 써도 됩니다.

## 코드 지도

| 위치 | 역할 |
|---|---|
| lib/setup.ts, scripts/check-setup.ts | 첫 설치 설정의 형식 검사 |
| scripts/setup-sql.mjs | 새 DB용 SQL 한 파일 만들기 |
| scripts/setup-secrets.mjs | 비밀키 만들기 (기존 값 유지) |
| app/page.tsx | 로그인, 회원 확인, 브랜드, 진단, 과제 화면 |
| app/login-card.tsx, lib/login-identity.ts | 이메일 로그인 |
| lib/auth.ts, lib/supabase.ts | 요청 인증, publishable 클라이언트 |
| lib/safe-fetch.ts, crawl.ts, analyze.ts | SSRF 방어, 공개 페이지 수집과 진단 |
| scripts/diagnose.ts | 앱 없이 같은 기준으로 진단 |
| app/monitor-workspace.tsx | 질문, 외부 AI 답변 기록, 주간 리포트, 고급 API 측정 |
| scripts/treg-measure.ts, lib/treg/* | Treg 측정: 질문·설정 읽기, 가격, 상한, 이어 하기. 앱과 DB 없이 실행 |
| lib/measurement.ts | 측정 결과 파일의 형식 검사와 집계. 스크립트와 앱이 함께 씀 |
| lib/measurement-import.ts, app/api/measurements, app/treg-panel.tsx | 결과 파일 가져오기와 실행 비교 |
| lib/names.ts | 조사가 붙은 이름까지 찾는 이름 비교. 앱과 스크립트가 함께 씀 |
| lib/collector-health.ts, app/api/ai-status | AI Gateway 연결 상태, 안전한 오류 문구 |
| lib/model-config.ts, observe.ts, grounding.ts | 고급 기능인 API 측정, 출처 근거 |
| lib/monitoring.ts | 질문별 지표와 비교 표본 |
| lib/app-origin.ts, google.ts, google-domain.ts, google-live.ts | OAuth 주소 검증, Google 연결 |
| app/api/cron/* | 예약 실행 진입점. 설정하지 않으면 작업 없이 끝남 |
| supabase/migrations/* | 테이블, RLS, 작업 중복 방지, 비밀키 검사 |
| operating-kit/* | 반복 작업용 빈 양식과 프롬프트 (앱이 읽지 않음) |
| lib/kit-check.ts, scripts/check-kit.ts | `my-business/` 점검 |

## 수정할 때 완료 기준

- `npm test`, `npm run typecheck`, `npm run build`를 통과합니다. 스키마를 바꾸면 `npm run test:db`도 통과합니다.
- 적용된 마이그레이션은 고치지 않고 새 파일을 추가합니다.
- 권한을 바꾸면 비회원 읽기·쓰기 거절, 자기 회원 등록 거절, Google 토큰 테이블 접근 거절을 확인합니다.
- OAuth를 바꾸면 `APP_URL`, PKCE와 state, 암호화, 도메인 불일치 거절을 확인합니다.
- AI Gateway가 없을 때도 화면과 예약 실행이 조용히 동작해야 합니다.
- Treg를 다루는 코드는 대역 프로그램(`tests/fixtures/fake-treg.mjs`)으로 시험합니다. 상한을 넘기지 않고, 받은 답에 두 번 돈을 내지 않으며, 실패를 "언급 안 됨"으로 세지 않아야 합니다.
- 가져온 측정 결과를 `seo_observations`나 API 지표에 섞지 않습니다. 앱은 Treg 키를 받지 않습니다.
- 화면 변경은 실제 브라우저에서 봅니다. 빌드 성공을 화면 확인이라고 하지 않습니다.
- 단위 테스트를 실제 Google, Supabase, AI 연결 성공으로 보고하지 않습니다.
- 공개 커밋 전에 회사명, 이메일, 프로젝트 ID, 실제 데이터, 비밀키, 스크린샷을 검사합니다. 예시는 `example.com`이나 `.example`을 씁니다.

## 의존성

- `package-lock.json`과 `npm ci`를 씁니다. `latest` 범위는 쓰지 않습니다.
- `package.json`의 `overrides`는 cheerio가 부르는 `css-what`을 보안 수정 버전(8.1 이상)으로 올립니다. cheerio가 직접 수정 버전을 쓰게 되면 지워도 됩니다.
- 에이전트가 `next dev`나 `next build`를 실행할 때 설치된 Next.js에 보안 권고가 있으면, Next.js가 첫 실행을 멈추고 업그레이드 안내를 출력합니다. 같은 명령을 다시 실행하면 진행됩니다. 사용자에게 알리고, 승인 없이 업그레이드하지 마세요.

## 클라우드 없이 검증하기

[로컬 전체 검사](BETA.md)를 씁니다. Docker가 없으면 `npm run test:db`와 CI 결과를 구분해 보고합니다. 테스트용 합성 데이터를 실제 성과로 표시하지 않습니다. 다른 비공개 저장소와 자동으로 동기화하지 않습니다.
