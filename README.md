# Brand Search OS Community

내 사이트가 검색과 AI 답변에 쓰일 준비가 되었는지 **처음 진단**하고, 고친 뒤의 결과를 **기록해 비교**하는 한국어 도구입니다. 자신의 계정에 직접 설치해 한 팀이 함께 씁니다.

고치고, 쓰고, 다시 확인하는 반복 작업은 앱이 대신하지 않습니다. 그 부분은 함께 들어 있는 [운영 키트](operating-kit/README.md)의 빈 양식과 에이전트 프롬프트로 진행합니다.

현재 버전은 `0.1.0-beta.1` 베타입니다. 확인한 것과 확인하지 못한 것은 [검증 기록](docs/VALIDATION.md)에 있습니다.

## 세 단계로 씁니다

| 단계 | 하는 일 | 쓰는 것 |
|---|---|---|
| 1. 진단 | 공개 페이지를 검사해 점수, 근거, 개선 과제를 만듭니다 | 앱 |
| 2. 개선 | 과제를 고르고, 고치고, 다시 확인하는 일을 매일·매주·매월 반복합니다 | [운영 키트](operating-kit/README.md) |
| 3. 기록·비교 | 다시 진단해 이전 결과와 비교하고, 실제 ChatGPT·Perplexity 답변을 붙여넣어 남깁니다 | 앱 |

## 가장 작게 시작하기

GitHub와 Supabase 계정만 있으면 내 컴퓨터에서 실행할 수 있습니다. AI 계정, Google 연결, 배포는 필요 없습니다. Supabase는 무료 플랜으로 시작할 수 있습니다. 막히면 [설치 가이드](docs/SETUP.md)에 화면별 설명과 문제 해결이 있습니다.

**준비:** [Node.js 24](https://nodejs.org/), [Git](https://git-scm.com/), GitHub 계정, [Supabase](https://supabase.com/) 계정

1. 이 저장소에서 **Use this template → Create a new repository**를 누르고 **Private**으로 내 사본을 만듭니다.
2. 터미널에서 내 사본을 받아 준비합니다. 첫 줄의 주소는 내 저장소 주소로 바꿉니다.

   ```bash
   git clone https://github.com/YOUR_ACCOUNT/YOUR_REPOSITORY.git my-search-os
   cd my-search-os
   npm ci
   npm run setup:sql
   cp .env.example .env.local
   ```

3. Supabase에서 **새 프로젝트**를 만듭니다. **Enable Data API**는 켜 둡니다. 프로젝트가 준비되면 **SQL Editor**에 방금 생긴 `supabase-install.sql` 파일의 전체 내용을 붙여넣고 한 번 실행합니다.
4. Supabase **Authentication → Users → Add user → Create new user**에서 내 이메일과 비밀번호로 사용자를 만듭니다. **Auto confirm user**는 켜 둡니다.
5. SQL Editor에서 새 쿼리를 열고, 이메일을 바꿔 실행합니다. 결과에 한 줄이 나와야 등록된 것입니다.

   ```sql
   insert into public.seo_members(user_id)
   select id from auth.users where email = 'YOUR_EMAIL'
   returning user_id;
   ```

6. `.env.local`을 열어 처음 두 값을 바꿉니다. Project URL과 publishable key(`sb_publishable_`로 시작)는 Supabase 프로젝트 화면의 **Connect** 또는 **Settings → API Keys**에 있습니다.
7. 설정을 점검하고 실행합니다.

   ```bash
   npm run setup:check
   npm run dev
   ```

8. 브라우저에서 <http://localhost:3000>을 열어 로그인하고, **브랜드 추가**로 내 사이트를 등록한 다음 **진단 실행**을 누릅니다.

여기까지가 기본 설치입니다. 이어서 **개선 과제**에서 할 일을 확인하고, **프롬프트 현황 → 외부 AI 답변 기록**에 실제 서비스에서 본 답변을 붙여넣어 보세요. 자세한 사용법은 [사용 가이드](docs/USER-GUIDE.md)에 있습니다.

### 에이전트에게 설치를 맡기기

파일과 터미널을 다룰 수 있는 에이전트에게 아래를 복사해 보내세요. 사이트 주소만 바꾸면 됩니다.

```text
아래 저장소로 Brand Search OS를 내 컴퓨터에 설치해 줘.
저장소: https://github.com/passeth/brand-search-os-community
분석할 사이트: https://www.example.com

기본 설치만 해 줘. 범위는 내 GitHub 비공개 사본, 내 새 Supabase 프로젝트, 로컬 실행, 로그인, 사이트 등록, 첫 진단까지야.
1. AGENTS.md, README.md, docs/SETUP.md를 먼저 읽고 "기본 설치" 순서대로 진행해 줘.
2. 직접 할 수 있는 일은 진행하고, 내 로그인이나 클릭이 필요한 단계만 화면과 버튼 이름으로 알려 줘.
3. Supabase 프로젝트를 만들기 전에 어느 조직에 만드는지, 비용이 생기는지 나에게 확인받아 줘.
4. 비밀번호와 비밀키를 채팅에 요구하거나 출력하지 마. 사용자 비밀번호는 내가 Supabase 화면에서 직접 입력할게.
5. 끝나면 실제로 확인한 것, 확인하지 못한 것, 내가 다음에 누를 메뉴를 나눠서 알려 줘.

다음은 내가 따로 요청할 때만 해 줘: Vercel 배포, Google 연결, AI Gateway와 API 측정, 예약 수집, 유료 결제.
내 홈페이지 수정이나 글 게시는 이 설치에 포함되지 않아.
```

## 선택: Google 성과 연결

Search Console의 검색 노출·클릭과 GA4의 방문을 앱에서 함께 봅니다. 자신의 Google Cloud 프로젝트와 OAuth 클라이언트, 대상 사이트의 접근 권한이 필요합니다. [설정 방법](docs/SETUP.md#선택-google-search-consolega4)

## 선택: API로 AI 답변 측정

Vercel AI Gateway를 연결하면 Gemini와 OpenAI 모델에 같은 질문을 보내 언급과 인용을 자동으로 집계합니다. AI 초안 작성도 이 연결을 씁니다. 사용량에 따라 비용이 생깁니다.

API 답변은 사람들이 ChatGPT 같은 서비스에서 실제로 보는 답변과 다를 수 있습니다. 그래서 기본 흐름에서 뺐고, 직접 붙여넣은 답변과 섞지 않고 따로 집계합니다. 연결하지 않으면 앱은 "연결 안 됨"으로 표시하고 나머지 기능은 그대로 동작합니다. [설정 방법](docs/SETUP.md#선택-api-측정과-ai-초안)

## 한계

- **진단은 한 번에 최대 5페이지입니다.** 같은 호스트의 공개 HTTPS 페이지가 서버에서 보내는 HTML만 읽습니다. JavaScript를 실행한 화면과 실제 속도는 검사하지 않습니다.
- **점수는 자체 점검표입니다.** 검색 순위, 색인 여부, AI 노출률이 아닙니다.
- **설치 하나는 한 팀용입니다.** 등록된 팀원은 모든 브랜드 데이터를 함께 봅니다. 고객별로 나누려면 설치도 따로 해야 합니다.
- **붙여넣은 AI 답변은 원문 기록입니다.** 브랜드 이름이 나왔는지는 표시하지만 API 측정 지표에 합산하지 않습니다.
- **에이전트가 앱에 기록을 자동으로 쓸 수 없습니다.** 이 버전에는 에이전트용 API나 토큰이 없습니다. 사람이 로그인해 남깁니다.
- 소비자용 ChatGPT·Perplexity 화면 자동 수집, 검색 순위·검색량 조회, 홈페이지 자동 게시는 제공하지 않습니다.
- Supabase 무료 프로젝트는 일주일 동안 거의 쓰지 않으면 일시 중지될 수 있습니다. 이때는 Supabase 화면에서 다시 켜야 합니다.

## 문서

| 읽는 사람 | 문서 |
|---|---|
| 설치하는 사람 | [설치 가이드](docs/SETUP.md) |
| 앱을 쓰는 사람 | [사용 가이드](docs/USER-GUIDE.md) |
| 개선을 반복하는 사람 | [운영 키트](operating-kit/README.md) |
| 개발 에이전트 | [AGENTS.md](AGENTS.md), [작업 절차](docs/AGENT-GUIDE.md) |
| 유지보수하는 사람 | [검증 기록](docs/VALIDATION.md), [로컬 전체 검사](docs/BETA.md), [보안](SECURITY.md), [디자인](docs/DESIGN-SYSTEM.md) |

## 개발과 검사

```bash
npm test
npm run typecheck
npm run build
npm run test:db   # 선택: 로컬 PostgreSQL이 있을 때
```

환경변수 없이도 빌드되며, 이때는 첫 설치 안내 화면이 나옵니다. 빌드 성공은 계정이나 DB 연결 성공을 뜻하지 않습니다.

## 라이선스

[MIT License](LICENSE). 외부 서비스의 약관과 비용, 의존성 라이선스는 각각 확인하세요. 회사 정보와 비밀값은 자신의 비공개 저장소와 환경변수에만 두세요.
