# 설치 가이드

앱을 설치하고 선택 기능을 더하는 방법입니다. 에이전트에게 맡긴다면 [AGENT-SETUP.md](../AGENT-SETUP.md)부터 시작하게 하세요. 필요한 곳에서 이 문서를 찾아옵니다.

**기본 설치**만 마치면 진단과 기록을 모두 쓸 수 있습니다. 나머지는 필요할 때 하나씩 더하세요.

| 범위 | 필요한 것 | 할 수 있는 일 |
|---|---|---|
| [기본 설치](#기본-설치) | GitHub, Supabase | 사이트 진단, 개선 과제, 진단 비교, AI 답변 직접 기록 |
| [선택: Treg 자동 측정](#선택-treg-자동-측정) | Treg 선불 계정 (앱 없이도 가능) | 실제 화면에 가까운 AI 답변을 자동으로 재고 지난달과 비교 |
| [선택: Vercel에 배포하기](#선택-vercel에-배포하기) | Vercel | 팀원이 각자 컴퓨터에서 접속 |
| [선택: Google Search Console·GA4](#선택-google-search-consolega4) | Google Cloud, 사이트 접근 권한 | 검색 노출·클릭, 방문 |
| [고급: API 측정과 AI 초안](#고급-api-측정과-ai-초안) | AI Gateway (유료 사용량) | 모델 API 답변 집계, AI 초안 |

두 주소를 헷갈리지 마세요. **도구 주소**는 이 앱이 열리는 곳(예: `http://localhost:3000`)이고, **분석 대상**은 앱에서 브랜드로 등록하는 내 홈페이지(예: `https://www.example.com`)입니다.

## 기본 설치

### 1. 내 사본 만들기

GitHub 저장소에서 **Use this template → Create a new repository**를 누르고 **Private**을 고릅니다. Fork는 공개로 만들어지므로 권하지 않습니다.

Node.js는 24를 권장합니다(최소 22.6). `node --version`으로 확인하세요.

```bash
git clone https://github.com/YOUR_ACCOUNT/YOUR_REPOSITORY.git my-search-os
cd my-search-os
npm ci
npm run setup:sql
cp .env.example .env.local
```

Windows PowerShell에서는 마지막 줄 대신 `Copy-Item .env.example .env.local`을 씁니다.

`npm run setup:sql`은 `supabase/migrations/`의 SQL을 순서대로 합쳐 `supabase-install.sql` 한 파일로 만듭니다. 외부에 연결하지 않으며, 이 파일은 Git에 올라가지 않습니다.

### 2. Supabase 프로젝트 만들기

Supabase에서 이 도구만 쓸 **새 프로젝트**를 만듭니다. 다른 앱이 쓰는 프로젝트에 설치하면 테이블이 충돌할 수 있습니다. 조직이 유료 플랜이면 프로젝트를 추가할 때 비용이 생길 수 있으니 먼저 확인하세요.

- **Enable Data API**: 켜 둡니다. 꺼져 있으면 앱이 데이터를 읽지 못합니다.
- **Grant API access to new tables automatically**: 꺼도 됩니다. 필요한 권한은 설치 SQL이 직접 지정합니다.

### 3. 테이블 만들기

1. 왼쪽 메뉴의 **SQL Editor**에서 새 쿼리를 엽니다.
2. 내 컴퓨터의 `supabase-install.sql`을 편집기로 열어 전체를 복사해 붙여넣고 **Run**을 누릅니다.
3. 확인 창이 나오면 방금 만든 새 프로젝트가 맞는지 보고 진행합니다.

전체가 한 번에 처리됩니다. 중간에 오류가 나면 아무것도 만들어지지 않으므로, 원인을 고친 뒤 다시 실행하면 됩니다. 성공한 뒤 다시 실행하면 이미 있다는 오류가 나며 기존 데이터는 바뀌지 않습니다.

### 4. 로그인할 사람 등록하기

1. **Authentication → Users → Add user → Create new user**를 엽니다.
2. 이메일과 비밀번호를 입력하고, **Auto confirm user**가 켜진 상태로 만듭니다. 비밀번호는 채팅이나 문서에 남기지 마세요.
3. SQL Editor에서 아래 SQL의 이메일을 바꿔 실행합니다.

```sql
insert into public.seo_members(user_id)
select id from auth.users where email = 'YOUR_EMAIL'
returning user_id;
```

결과에 한 줄이 나오면 등록된 것입니다. 한 줄도 나오지 않으면 이메일이 다르거나 사용자를 아직 만들지 않은 것입니다. `duplicate key` 오류는 이미 등록되었다는 뜻입니다.

팀원을 추가할 때도 사용자 만들기와 이 SQL을 모두 해야 합니다. 로그인 계정만으로는 데이터를 볼 수 없습니다. 등록된 팀원은 모든 브랜드 데이터를 함께 봅니다.

앱에 회원가입 화면은 없습니다. Supabase Authentication 설정의 **Allow new users to sign up**도 꺼 두는 것을 권합니다.

### 5. 환경변수 넣기

`.env.local`을 열어 두 값을 바꿉니다. 나머지는 비워 둡니다.

| 변수 | 값 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL (`https://…supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key (`sb_publishable_…`) |

두 값은 Supabase 프로젝트 화면의 **Connect** 또는 **Settings → API Keys**에 있습니다. 이 두 값은 브라우저에 공개되는 값입니다. **secret 키와 service_role 키는 절대 넣지 마세요.**

### 6. 실행하기

```bash
npm run setup:check
npm run dev
```

`setup:check`는 값의 형식만 봅니다. 실제 연결은 로그인으로 확인합니다. 브라우저에서 <http://localhost:3000>을 엽니다. `npm run dev`는 이 컴퓨터에서만 접속할 수 있게 열립니다.

"첫 설치 설정이 필요합니다" 화면이 나오면 `.env.local`을 고친 뒤 서버를 껐다가(Ctrl+C) 다시 실행하세요.

### 7. 첫 사이트와 첫 진단

1. 이메일로 로그인합니다. 처음에는 브랜드가 없는 빈 화면이 정상입니다.
2. **브랜드 추가**를 누르고 브랜드명과 공식 홈페이지(HTTPS)를 넣습니다. 대상 고객, 핵심 키워드, 비교 브랜드는 나중에 채워도 됩니다. 사이트·질문 언어도 API 측정을 쓸 때만 필요합니다.
3. **진단 실행**을 누릅니다. 보통 1~2분 안에 끝납니다.
4. **사이트 진단**에서 근거를, **개선 과제**에서 할 일을 확인합니다.

다음 순서는 [사용 가이드](USER-GUIDE.md)에 있습니다. 기본 설치는 여기서 끝입니다.

## 선택: Treg 자동 측정

고정 질문을 ChatGPT, Gemini, Google AI 모드, Google AI 개요의 화면과 Perplexity API 모델에 묻고, 이름이 나왔는지와 우리 사이트가 인용되었는지를 셉니다. **앱이 없어도 쓸 수 있습니다.** 앱이 있으면 결과 파일을 올려 지난 실행과 비교합니다.

먼저 알아둘 것:

- [Treg](https://github.com/superdesigndev/treg)는 선불로 쓰는 외부 유료 서비스입니다. 이 프로젝트와 관계가 없으며 약관과 요금은 Treg가 정합니다.
- 답변은 로그인하지 않은 화면에서 옵니다. 로그인한 고객이 보는 답과 다를 수 있습니다.
- Perplexity 결과는 소비자 사이트가 아니라 API 모델의 답입니다.
- 질문과 엔진마다 답을 한 번만 받습니다. 표본 하나이므로 작은 변화는 우연일 수 있습니다.
- 순위나 인용을 약속하지 않습니다.

### 1. Treg 준비하기

계정, 로그인, 충전은 사람이 직접 합니다.

1. [Treg 설치 안내](https://github.com/superdesigndev/treg#readme)에 따라 설치합니다. macOS와 Linux의 공식 명령은 아래와 같습니다. 인터넷에서 받은 스크립트를 실행하는 명령이니 먼저 내용을 확인하세요.

   ```bash
   curl -fsSL https://treg.to/install.sh | sh
   treg --version
   ```

2. `treg login`으로 로그인합니다. 가격과 예상 비용은 로그인하지 않아도 볼 수 있습니다.
3. 필요한 만큼만 충전하고 **자동 충전(auto top-up)은 꺼 둡니다.** 측정 스크립트는 충전하지 않습니다.

1.x 버전은 하루 한 번 스스로 업데이트합니다. 예약 측정처럼 같은 버전이 필요하면 `TREG_NO_AUTO_UPDATE=1`을 설정하세요. Treg 키를 이 저장소의 환경변수나 파일에 넣을 필요는 없습니다.

### 2. 질문과 설정 준비하기

[운영 키트](../operating-kit/README.md)를 `my-business/`로 복사했다면 두 파일을 채웁니다.

- `my-business/questions.md`: 상태가 `사용`인 질문을 읽습니다.
- `my-business/measure.config.json`: 아래처럼 씁니다.

```json
{
  "brandNames": ["예시자전거 | Example Bikes"],
  "ownDomains": ["https://www.example.com"],
  "competitors": ["비교사 A", "비교사 B"],
  "country": "KR",
  "language": "ko",
  "engines": ["chatgpt", "gemini", "ai_mode", "ai_overviews", "perplexity"]
}
```

이름의 다른 표기는 `|`로 잇습니다. "예시자전거는"처럼 조사가 붙어도 찾습니다. `ownDomains`에는 우리만 쓰는 도메인을 적습니다. 여러 판매자가 함께 쓰는 쇼핑몰 주소는 구분해 셀 수 없어 받지 않습니다. `npm run kit:check`로 형식을 점검하세요.

### 3. 비용부터 보기

```bash
npm run measure -- --dry-run
```

호출 수와 예상 비용을 지금 카탈로그 가격으로 보여 주고 끝납니다. 유료 호출은 없습니다. 2026-12-20에 읽은 가격은 이렇습니다.

| 엔진 | 한 번 | 질문 10개 | 질문 20개 | Treg 도구 이름 |
|---|---|---|---|---|
| ChatGPT | $0.0020 | $0.0200 | $0.0400 | `cloro.ai-search.chatgpt.scrape` |
| Gemini | $0.0016 | $0.0160 | $0.0320 | `cloro.ai-search.gemini.scrape` |
| Google AI 모드 | $0.0016 | $0.0160 | $0.0320 | `cloro.google.serp.ai_mode` |
| Google AI 개요 | $0.0020 | $0.0200 | $0.0400 | `cloro.google.serp.organic` |
| Perplexity (API 모델) | 약 $0.0059 | 약 $0.0586 | 약 $0.1172 | `dataforseo.ai-optimization-perplexity-llm-responses-live` |
| 합계 | | **약 $0.13** | **약 $0.26** | |

지금 가격은 `treg --json catalog get <도구 이름>`의 `cost`에서 봅니다. Google AI 개요는 개요가 나오지 않은 검색에도 요금이 붙습니다. 실패한 호출은 한 번 다시 시도합니다.

### 4. 상한을 정해 측정하기

```bash
npm run measure -- --cap 0.20
```

`--cap`은 달러이며 반드시 적어야 합니다. 다음 호출이 상한을 넘길 수 있으면 그 전에 멈춥니다. 결과는 `treg-results/날짜-번호/`에 남습니다.

| 파일 | 내용 |
|---|---|
| `summary.md` | 엔진별 이름 언급과 인용 n/N, 실패, 비용 |
| `result.json` | 앱에 올릴 파일. 답변 원문은 들어 있지 않습니다 |
| `raw/` | 답변 원문. 이 컴퓨터에만 둡니다 |

`treg-results/`는 Git에 올라가지 않습니다. 중간에 멈췄다면 24시간 안에 이어서 합니다. 이미 받은 답에는 다시 돈을 내지 않습니다.

```bash
npm run measure -- --cap 0.20 --resume 2030-01-31-a1b2c3
```

실패한 질문과 "AI 개요 없음"은 "언급 안 됨"으로 세지 않습니다. 브랜드 이름이 들어간 질문은 따로 셉니다.

### 5. 앱에서 비교하기

1. 앱에서 같은 홈페이지의 브랜드를 고르고 **프롬프트 현황 → Treg 자동 측정**을 엽니다.
2. `result.json`을 고르고 **결과 가져오기**를 누릅니다. 최대 1MB입니다.
3. 엔진마다 이번과 지난 실행의 n/N, 날짜, 두 번 모두 답이 온 같은 질문의 변화를 봅니다.

같은 파일을 다시 올려도 바뀌지 않습니다. 이어서 측정한 파일을 올리면 같은 실행의 이전 결과를 바꿉니다. 다른 브랜드의 파일은 받지 않습니다. 이름, 도메인, 나라, 언어 설정이 바뀌면 이전 실행과 비교하지 않습니다.

이미 설치한 앱이라면 먼저 [업데이트](#기존-설치-업데이트)의 `20261220150000_treg_measurements.sql`을 적용하세요.

## 선택: Vercel에 배포하기

팀원이 함께 접속하거나 예약 실행을 쓰려면 배포가 필요합니다. 자신의 Vercel 계정에 새 프로젝트를 만드세요.

1. Vercel에서 내 비공개 저장소를 **Import**합니다. 또는 CLI로 연결합니다: `npm i -g vercel`, `vercel login`, `vercel link`.
2. Production 환경변수에 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `APP_URL`을 넣습니다. `APP_URL`은 배포된 도구 주소이며 경로 없이 `https://`로 시작합니다.
3. 배포합니다(CLI는 `vercel deploy --prod`). `NEXT_PUBLIC_` 값은 빌드에 들어가므로 바꾸면 다시 배포해야 합니다.
4. Supabase Authentication의 **Site URL**을 배포 주소로 바꿉니다.
5. 배포 주소에서 로그인, 진단 저장, 미등록 계정 차단을 확인합니다.

`vercel.json`에는 하루 한 번씩 실행되는 예약 두 개가 있습니다. Google 연결이나 API 측정을 쓰지 않으면 그냥 두세요. `CRON_SECRET`이 없으면 아무 작업도 하지 않고 정상(200, `cron_not_configured`)으로 끝납니다.

`.env.local`과 `.vercel/`은 Git에 올리지 마세요. `vercel env pull`을 쓸 때는 `.env.vercel.production`처럼 다른 파일 이름을 지정해 로컬 설정을 덮어쓰지 않게 하세요.

## 선택: 서버 비밀키와 예약 인증

Google 연결과 고급 API 예약 수집에 함께 필요합니다. 둘 다 쓰지 않으면 건너뜁니다. Treg에는 필요 없습니다.

```bash
npm run setup:secrets
```

`.env.local`의 빈 `CRON_SECRET`과 `GOOGLE_TOKEN_KEY`를 만들고, 이미 있는 값은 유지합니다. 화면에는 `CRON_SECRET`의 해시만 나옵니다. 그 해시를 SQL Editor에서 등록합니다.

```sql
insert into public.seo_monitor_credentials(singleton, secret_hash)
values (true, '출력된_64자리_해시')
on conflict (singleton) do update set secret_hash = excluded.secret_hash;
```

DB에는 해시만 저장합니다. 원문 비밀키를 SQL에 붙여넣지 마세요. 배포 환경에는 같은 `CRON_SECRET` 원문을 서버 환경변수로 넣습니다. 해시를 다시 확인하려면 다음을 실행합니다.

```bash
node --env-file=.env.local -e "console.log(require('node:crypto').createHash('sha256').update(process.env.CRON_SECRET).digest('hex'))"
```

## 선택: Google Search Console·GA4

대상 사이트에 접근 권한이 있는 Google 계정과 자신의 Google Cloud 프로젝트가 필요합니다. 먼저 [서버 비밀키와 예약 인증](#선택-서버-비밀키와-예약-인증)을 마치세요.

1. Search Console에서 사이트 소유권을 확인합니다. URL 접두어 속성은 HTTPS와 www 유무까지 같아야 합니다.
2. GA4 속성과 웹 스트림을 준비하고 태그를 **내 홈페이지**에 설치합니다. 이 도구에 태그를 넣는 것이 아닙니다.
3. Google Cloud에서 Search Console API, Google Analytics Data API, Google Analytics Admin API를 켭니다.
4. OAuth 동의 화면을 만듭니다. 테스트 상태라면 사용할 Google 계정을 테스트 사용자로 추가합니다.
5. 웹 애플리케이션 OAuth 클라이언트를 만들고, 승인된 리디렉션 URI에 `APP_URL/api/google/callback`을 넣습니다. 로컬은 `http://localhost:3000/api/google/callback`입니다.
6. 범위는 읽기 전용 두 개입니다: `https://www.googleapis.com/auth/webmasters.readonly`, `https://www.googleapis.com/auth/analytics.readonly`.
7. `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`을 넣고 `npm run setup:check -- --google`로 점검한 뒤 서버를 다시 시작하거나 배포합니다.
8. 앱의 **모니터링 대시보드**에서 **Google 계정 연결**을 누르고 같은 탭에서 승인합니다.
9. **연결 가능한 속성 찾기 → 속성 선택 → GA4 측정 도메인 확인 → 선택한 속성 저장 → 지금 동기화** 순서로 진행합니다.

알아둘 점:

- OAuth 앱이 테스트 상태이면 연결이 7일 뒤 만료될 수 있습니다. 오래 쓰려면 Google의 게시·검증 요건을 확인하세요.
- 일별 성과는 처리 지연 때문에 최근 3일을 뺀 28일입니다. 실시간 값은 최근 30분이며 일별 합계에 더하지 않습니다.
- 인증 성공, 태그 설치, 실제 방문 수신은 각각 따로 확인해야 합니다. 0건이면 태그 ID, 도메인, CSP, 동의 설정, 광고 차단을 살펴보세요.
- 자동 page_view와 직접 전송을 함께 켜면 방문이 두 번 잡힐 수 있습니다.
- `GOOGLE_TOKEN_KEY`를 잃어버리거나 바꾸면 Google을 다시 연결해야 합니다.

### 페이지별 문의 결과

**모니터링 대시보드**에서 페이지 URL을 넣으면 API 인용과 GA4 이벤트 `consultation_click`(문의 클릭), `generate_lead`(리드)를 봅니다. 두 이벤트는 내 사이트에 직접 심어야 합니다. 클릭은 리드가 아니며, 인용 때문에 문의가 생겼다는 뜻도 아닙니다.

## 고급: API 측정과 AI 초안

자동 측정이 목적이면 [Treg](#선택-treg-자동-측정)를 먼저 보세요. 이 기능은 모델 API의 답이 필요하거나 AI 초안을 쓸 때만 연결합니다.

Vercel AI Gateway로 모델 API에 질문을 보내 언급과 인용을 집계하고, 질문 초안·콘텐츠 초안·AI 전략을 만듭니다. **호출할 때마다 비용이 생깁니다.** API 답변은 사람들이 ChatGPT 같은 서비스에서 보는 답변과 다를 수 있습니다.

연결하지 않으면 앱은 "API 측정: 연결 안 됨 (선택 기능)"으로 표시하고 관련 버튼을 끕니다. 나머지 기능은 그대로 씁니다.

1. 로컬에서는 자신의 Gateway 키를 `.env.local`의 `AI_GATEWAY_API_KEY`에 넣습니다. Vercel 배포에서는 프로젝트의 OIDC 인증을 쓸 수 있습니다.
2. `npm run setup:check -- --ai`로 점검하고 서버를 다시 시작합니다.
3. **브랜드 관리**에서 사이트 언어를 한국어 또는 English로 정합니다. 미지정이면 API 측정을 하지 않습니다.
4. **프롬프트 현황**에 질문을 등록하고 한 개만 **API로 측정**해 답변과 출처가 저장되는지 봅니다. 엔진 선택과 여러 질문 수집은 같은 화면 아래의 **고급: API 측정**에 있습니다.

모델은 `lib/model-config.ts`에 있습니다. 기본 Gemini는 `google/gemini-2.5-flash-lite`(Google 검색), OpenAI는 `openai/gpt-4.1-mini`(웹 검색)입니다. 두 모델을 모두 재면 호출도 두 번입니다. 잔액을 확인하지 못하거나 0 이하이면 측정을 시작하지 않습니다. 앱은 크레딧을 사지 않습니다.

### 예약 수집

Vercel 배포에서만 실행됩니다. 내 컴퓨터에서 실행한 앱은 예약 수집을 하지 않습니다.

1. [서버 비밀키와 예약 인증](#선택-서버-비밀키와-예약-인증)을 마칩니다.
2. **모니터링 대시보드**에서 주기와 질문 수를 정하고 자동 수집을 켭니다. 기본은 꺼짐입니다.
3. 예정 시각이 지난 뒤 앱의 실행 기록과 Vercel 로그를 함께 확인합니다. 수동 실행이 성공했다고 예약 실행도 확인된 것은 아닙니다.

API 수집은 UTC 00:00(한국 09시), Google 동기화는 UTC 01:00(한국 10시)에 요청합니다. 정확한 시각은 Vercel 플랜에 따라 다릅니다. 예약은 Gemini만 쓰며 브랜드당 1~10개, 전체 하루 20개까지입니다.

| 상태 | 매일 실행 결과 |
|---|---|
| `CRON_SECRET` 없음 | 200 `cron_not_configured`, 아무 작업 없음 |
| 자동 수집을 켠 브랜드 없음 | 200 `no_enabled_schedule`, AI 호출 없음 |
| 켰지만 Gateway 미연결 | 503 `not_connected`, 수집하지 않음. 연결하거나 자동 수집을 끄세요 |
| 켰고 잔액 없음 또는 확인 실패 | 402 또는 503, 수집하지 않음 |

## 기존 설치 업데이트

먼저 DB를 백업하고, 아직 적용하지 않은 `supabase/migrations/` 파일만 파일명 순서대로 실행합니다. `supabase-install.sql`은 새 프로젝트용이므로 쓰지 않습니다.

| 파일 | 바뀌는 것 |
|---|---|
| `20261016154947_seed_brand_keywords.sql` | 브랜드 키워드를 추적 목록에 등록합니다. 편집하거나 중지한 항목은 유지합니다 |
| `20261115143000_monitor_reap_only.sql` | 끝나지 않은 실행 기록을 정리합니다 |
| `20261115150000_language_cohorts.sql` | 사이트·질문 언어를 추가합니다. 기존 값은 미지정(`und`)으로 둡니다 |
| `20261220090000_optional_api_schedule.sql` | 자동 수집을 켜지 않은 설치에서 매일 실행이 조용히 끝나게 합니다 |
| `20261220150000_treg_measurements.sql` | Treg 결과 파일을 저장할 표를 만듭니다. 기존 기록은 건드리지 않습니다 |

마지막 두 파일을 적용하기 전에도 앱은 동작합니다. Treg 결과를 가져올 때만 마지막 파일이 필요합니다. 언어를 정하기 전의 API 응답은 "과거 기록 · 언어 미검토"로 남고 새 집계에 합산하지 않습니다.

## 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 첫 설치 설정 화면이 계속 나옴 | `.env.local`의 예시 값을 바꿨는지, `setup:check`를 통과하는지, 서버를 다시 시작했는지 |
| 이메일 또는 비밀번호 오류 | Supabase Users에 사용자가 있는지, 이메일이 확인된 상태인지 |
| 로그인했지만 "권한 확인이 필요합니다" | 4번의 회원 등록 SQL 결과에 한 줄이 나왔는지 |
| 로그인 뒤 데이터 오류 | 설치 SQL이 끝까지 성공했는지, **Enable Data API**가 켜져 있는지 |
| 갑자기 연결되지 않음 | Supabase 무료 프로젝트가 일시 중지되었는지 |
| 진단 실패: 공개 HTTPS 주소 | 주소가 `https://`인지, 외부에서 열리는지 |
| 진단 실패: robots.txt | 내 사이트의 `/robots.txt`가 정상 텍스트(200)나 404를 돌려주는지, `BrandSearchOS` 또는 전체 봇을 막고 있는지 |
| 시간당 한도 | 진단과 AI 실행을 합쳐 한 사람당 시간당 20회입니다. 다음 정각 이후 다시 시도하세요 |
| API 측정: 연결 안 됨 | 정상입니다. 쓰려면 AI Gateway를 연결하세요 |
| `treg`를 찾지 못함 | 새 터미널에서 `treg --version`이 되는지, 다른 위치라면 `TREG_BIN`에 전체 경로를 넣었는지 |
| 측정이 시작되지 않음 | `--cap`을 적었는지, 잔액이 예상 비용보다 많은지. 스크립트는 충전하지 않습니다 |
| 결과 파일을 저장하지 않음 | 화면에 나온 이유를 보세요. `raw/`의 파일이 아니라 `result.json`인지, 선택한 브랜드의 홈페이지와 `ownDomains`가 같은지 |
| Google `redirect_uri_mismatch` | `APP_URL`과 Google의 승인된 URI가 글자까지 같은지 |
| Google 도메인 불일치 | 분석 대상, Search Console 속성, GA4 웹 스트림의 도메인이 맞는지 |
| GA4 실시간은 있는데 일별이 없음 | 최근 3일은 제외합니다. 새 태그라면 며칠 기다리세요 |
| 예약 작업 인증 실패(500) | DB에 등록한 해시가 현재 `CRON_SECRET`의 해시인지 |
