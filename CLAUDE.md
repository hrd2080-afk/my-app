# 세일즈메이트 (SalesMate) 프로젝트 규칙서

@AGENTS.md

## 프로젝트 한 줄 소개

병원·사무실·학원 정기청소 서비스의 영업·마케팅 담당자(김중환, 1명)가 제안 메일, SNS 홍보 글, 서비스 소개 문구 초안을 빠르게 만드는 웹 앱이다. 기획 내용은 [PRD.md](PRD.md)가 기준이며, 기능·범위가 헷갈리면 PRD를 먼저 확인한다.

## 기술 스택과 배포

- 기술 스택은 PRD 8번에 정한 대로 **Next.js로 고정**한다. 다른 프레임워크로 바꾸거나 마이그레이션을 제안하지 않는다.
- 배포는 **Vercel**을 사용한다. 배포 주소: https://my-app-dusky-zeta-21.vercel.app (Vercel 팀 `hrd2080-5834s-projects`, 프로젝트 `my-app`)
- AI 글 작성은 Anthropic SDK(`@anthropic-ai/sdk`)로 서버 쪽 코드에서만 호출한다. 키 이름은 `ANTHROPIC_API_KEY`이며 `NEXT_PUBLIC_`을 붙이지 않는다.
- 이 Next.js 버전은 예전과 다른 점이 많으므로, 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 관련 문서를 확인한다 (AGENTS.md 참고).

## 폴더 구조

| 경로 | 역할 |
|---|---|
| `app/page.tsx` | 화면 (must 1 서비스 정보 등록, must 2 초안 작성) |
| `app/api/generate/route.ts` | AI에게 초안을 요청하는 서버 API |
| `lib/salesmate.ts` | 화면과 서버가 함께 쓰는 규칙 (필수 항목, 분량, 대상별 강조점) |
| `PRD.md` | 서비스 기획서 |

자주 쓰는 명령: `npm run dev`(개발 서버), `npm run build`(빌드 확인), `npm run lint`(코드 검사)

## 작업 규칙

- 모든 설명과 주석은 **한국어**로 작성한다.
- 새 파일은 **my-app 폴더 안에만** 만든다.
- PRD 6번의 "이번에 절대 만들지 않을 것"(로그인, 자동 발송, CRM·결제, 이미지 생성, 다른 글 종류, 모바일 앱)은 만들지 않는다. 필요해 보이면 먼저 물어본다.
- PRD 5번의 "AI가 지킬 규칙"을 바꾸면 `lib/salesmate.ts`와 `app/api/generate/route.ts`의 규칙도 함께 맞춘다.
- 코드를 바꾸면 반드시 **무엇을 왜 바꿨는지 한 줄로** 알려 준다.
- 서브에이전트는 작업이 크거나, 검토처럼 다른 눈이 필요할 때만 쓴다.

## 비밀 정보 규칙

- `.env` 등 비밀 정보 파일과 `node_modules` 폴더는 `.gitignore`에 등록해 두고, **절대 커밋하지 않는다.**
- 외부 서비스 인증이 필요하면 토큰 값을 사용자에게 묻거나 채팅에 출력하지 말고, `.env`에 있는 값을 읽어서 사용한다. 토큰 값은 명령 출력·로그·파일 어디에도 그대로 남기지 않는다.
  - 예: Supabase를 쓸 상황이 생기면 Supabase CLI를 설치해 `.env`의 `SUPABASE_ACCESS_TOKEN`으로 작업한다.
  - 예: Vercel 작업(배포 등)이 필요하면 Vercel CLI를 설치해 `.env`의 `VERCEL_TOKEN`으로 인증해 작업한다.
- `.env`에 필요한 값이 없으면, 어떤 이름의 값을 넣어야 하는지만 알려 주고 사용자가 직접 넣게 한다.
- 개인정보(고객 이름, 연락처, 환자 정보)는 코드·예시·테스트 데이터에 넣지 않는다 (PRD 7번).

## 커밋 규칙

- 커밋 메시지는 **한국어로**, 무엇을 왜 바꿨는지 **한 줄로** 적는다.
- 커밋하기 전에 `git status`와 `git diff --cached --name-only`로 `.env` 같은 비밀 값 파일이 커밋에 들어가지 않았는지 확인한다.
- 커밋과 GitHub 푸시는 사용자가 요청할 때만 한다.
