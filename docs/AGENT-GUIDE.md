# 에이전트용 설치·작업 절차

## 기본값은 최소 설치입니다

사용자가 설치를 요청하면 **GitHub 비공개 사본, 새 Supabase 프로젝트, 로컬 실행, 첫 진단**까지만 진행합니다. 아래는 사용자가 따로 요청할 때만 합니다.

- Vercel 배포
- Google 연결
- AI Gateway, API 측정, AI 초안
- 예약 수집
- 홈페이지 수정이나 글 게시

연결하지 않은 기능은 오류가 아니라 "선택 안 함"으로 보고합니다.

## 시작 전에 확인할 것

사용자가 이미 준 정보는 다시 묻지 않습니다. 필요한 것은 사본을 만들 GitHub 계정, Supabase 조직, 관리자 이메일, 분석할 사이트입니다.

- 도구 주소(`APP_URL`)와 분석 대상(`seo_brands.domain`)은 다릅니다.
- Supabase 프로젝트를 만들기 전에 대상 조직과 비용 발생 여부를 확인받습니다.
- 비밀번호와 비밀키를 대화에 요구하거나 출력하지 않습니다.

## 설치 순서

1. 로컬 AGENTS.md와 설치 문서, Git 상태, 원격 저장소를 확인합니다. 다른 설치의 `.env.local`이나 `.vercel`을 복사하지 않습니다.
2. [기본 설치](SETUP.md#기본-설치)를 순서대로 진행합니다. 새 DB에는 `npm run setup:sql`로 만든 파일을 한 번 적용합니다. 기존 DB라면 적용 이력을 먼저 확인하고, 빠진 마이그레이션만 적용하며, 초기화하지 않습니다.
3. 최초 사용자의 비밀번호는 사용자가 Supabase 화면에서 직접 입력합니다. 승인된 사용자만 `seo_members`에 넣습니다.
4. `npm run setup:check`의 성공은 값의 형식이 맞다는 뜻입니다. 로그인과 빈 브랜드 화면을 실제로 확인합니다.
5. 사용자의 사이트를 화면에서 등록하고 진단을 실행합니다. 근거와 개선 과제가 저장되었는지 봅니다.
6. 저장소 위치, 실행 방법, 확인한 것, 확인하지 못한 것, 다음에 누를 메뉴를 알려 줍니다.

선택 기능을 요청받으면 [설치 가이드](SETUP.md)의 해당 절을 따릅니다. 인증 성공, 데이터 조회 성공, 실제 방문 수신, 예약 실행은 각각 따로 확인하고 보고합니다. 아직 일어나지 않은 예약 실행을 완료로 쓰지 않습니다.

## 설치한 뒤의 반복 작업

고치고 다시 확인하는 일은 [운영 키트](../operating-kit/README.md)의 양식과 프롬프트를 씁니다. 게시, 병합, 유료 측정, 계정 설정은 사람의 승인이 필요합니다.

이 버전에는 에이전트가 앱에 기록을 쓰는 API나 토큰이 없습니다. 팀원의 비밀번호나 service role 키로 우회하지 마세요. 붙여넣을 내용을 준비해 사람에게 건네면 됩니다.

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
| app/monitor-workspace.tsx | 질문, 외부 AI 답변 기록, 주간 리포트 |
| lib/collector-health.ts, app/api/ai-status | AI Gateway 연결 상태, 안전한 오류 문구 |
| lib/model-config.ts, observe.ts, grounding.ts | 선택 기능인 API 측정, 출처 근거 |
| lib/monitoring.ts | 질문별 지표와 비교 표본 |
| lib/app-origin.ts, google.ts, google-domain.ts, google-live.ts | OAuth 주소 검증, Google 연결 |
| app/api/cron/* | 예약 실행 진입점. 설정하지 않으면 작업 없이 끝남 |
| supabase/migrations/* | 테이블, RLS, 작업 중복 방지, 비밀키 검사 |
| operating-kit/* | 반복 작업용 빈 양식과 프롬프트 (앱이 읽지 않음) |

## 수정할 때 완료 기준

- `npm test`, `npm run typecheck`, `npm run build`를 통과합니다. 스키마를 바꾸면 `npm run test:db`도 통과합니다.
- 적용된 마이그레이션은 고치지 않고 새 파일을 추가합니다.
- 권한을 바꾸면 비회원 읽기·쓰기 거절, 자기 회원 등록 거절, Google 토큰 테이블 접근 거절을 확인합니다.
- OAuth를 바꾸면 `APP_URL`, PKCE와 state, 암호화, 도메인 불일치 거절을 확인합니다.
- AI Gateway가 없을 때도 화면과 예약 실행이 조용히 동작해야 합니다.
- 화면 변경은 실제 브라우저에서 봅니다. 빌드 성공을 화면 확인이라고 하지 않습니다.
- 단위 테스트를 실제 Google, Supabase, AI 연결 성공으로 보고하지 않습니다.
- 공개 커밋 전에 회사명, 이메일, 프로젝트 ID, 실제 데이터, 비밀키, 스크린샷을 검사합니다. 예시는 `example.com`이나 `.example`을 씁니다.

## 의존성

- `package-lock.json`과 `npm ci`를 씁니다. `latest` 범위는 쓰지 않습니다.
- `package.json`의 `overrides`는 cheerio가 부르는 `css-what`을 보안 수정 버전(8.1 이상)으로 올립니다. cheerio가 직접 수정 버전을 쓰게 되면 지워도 됩니다.
- 에이전트가 `next dev`나 `next build`를 실행할 때 설치된 Next.js에 보안 권고가 있으면, Next.js가 첫 실행을 멈추고 업그레이드 안내를 출력합니다. 같은 명령을 다시 실행하면 진행됩니다. 사용자에게 알리고, 승인 없이 업그레이드하지 마세요.

## 클라우드 없이 검증하기

[로컬 전체 검사](BETA.md)를 씁니다. Docker가 없으면 `npm run test:db`와 CI 결과를 구분해 보고합니다. 테스트용 합성 데이터를 실제 성과로 표시하지 않습니다. 다른 비공개 저장소와 자동으로 동기화하지 않습니다.
