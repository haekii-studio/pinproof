# PINProof

화면에서 찾은 UI·UX 문제를 AI 에이전트가 고치게 하고, 그 기록을 자기 서버에 쌓아 자기 UI 스킬과 하네스를 개선하는 도구입니다.

## 제품 방향

중심은 **UI 자가 개선 루프**입니다. 화면을 사람이 직접 확인하는 기능은 다른 도구로 대체되기 쉽지만, 문제 · 수정 · 판정을 이은 기록은 쓸수록 쌓여 자기 에이전트를 낫게 하기 때문입니다.

`찾기(확장프로그램) → 고치기(에이전트) → 검수(사람) → 쌓기(서버) → 배우기(MCP) → 스킬 · 하네스에 적용 → 재발 확인 → 다시 배우기`

- 새 기능은 루프의 어느 단계를 잇거나 낫게 하는지 적고, 적을 수 없으면 뒤로 미룹니다.
- 확장프로그램은 입구로 유지하되, 담는 기능을 늘리는 것 자체를 목표로 삼지 않습니다.
- 성과는 규칙을 적용한 뒤 같은 유형의 문제가 줄었는지로 봅니다.
- 스킬과 하네스는 사용자가 승인한 뒤에만 바꿉니다.

새 기능을 기획하거나, 우선순위를 정하거나, 소개 문구를 고칠 때는 [서비스 컨셉과 방향](docs/decisions/direction.md)을 먼저 읽습니다.

## 저장소 구성

모노레포(npm workspaces)로 Chrome 확장프로그램과 웹사이트를 함께 관리합니다.

| 경로 | 역할 |
| --- | --- |
| `apps/extension` | WXT + React 19 + TypeScript 기반 PINProof Chrome 확장프로그램 |
| `apps/web` | 소개(온보딩) 페이지와 PINProof Archive (React 19 · Vite · TanStack Router/Query · Tailwind CSS v4 · FSD, Archive 화면은 Haekii UI) |
| `apps/runner` | 패널의 [보내기] 를 받아 고른 에이전트를 내 컴퓨터에서 실행하는 러너 (의존성 없는 Node 스크립트, 시제품) |
| `apps/server` | 넘긴 항목의 원문을 받아 쌓고 에이전트가 MCP 로 읽고 고친 내용을 남기는 셀프호스팅 PINProof 서버 (의존성 없는 Node 스크립트 + `node:sqlite`, 2단계). 서버 주소를 열면 `apps/web` 의 PINProof Archive 를 보여 줌 |
| `packages/shared` | `.pinproof/` 도메인 타입, 마크다운 파서·렌더러, 무채색 디자인 토큰(`tokens.css`), `Paperlogy` 폰트 자산 |

## 문서

모든 문서는 [docs/README.md](docs/README.md) 목차에서 찾아갑니다. 동작 원리(`architecture/`), 결정(`decisions/`), 절차(`guides/`), 기능별 기대 동작과 검증 방법(`features/`)으로 나뉘고, 문서마다 관련 코드 · 값의 정본 · 검증을 맨 위 요약 표에 둡니다.

## 명칭

| 대상 | 이름 | 한글 이름(필요할 때만) |
| --- | --- | --- |
| 제품 전체 | PINProof | 핀프루프 |
| `apps/extension` | PINProof 확장프로그램 | 핀프루프 확장프로그램 |
| `apps/web`의 `/archive` | PINProof Archive | 핀프루프 아카이브 |
| `apps/web`의 `/` | 소개 페이지 | — |

화면 문구와 문서는 영문 이름을 기본으로 쓰고, `Pinproof`처럼 대소문자를 바꿔 쓰지 않습니다. 제품 이름의 정본은 `packages/shared/src/brand.mjs` 입니다. 코드의 화면 문구에는 이름을 직접 적지 말고 `BRAND` · `ARCHIVE_NAME` 상수를 쓰고, 이름을 바꿀 때는 `npm run rename:brand -- <새 이름>` 으로 문서까지 한 번에 바꿉니다([제품 이름 바꾸기](docs/guides/rename-brand.md)).

## 로드맵

상위 목표는 #8(반복되는 화면 수정 패턴을 에이전트 규칙으로 되돌리기)이고, 우선순위는 위의 "제품 방향" 을 따릅니다. 확장프로그램 · 서버와 수집 · 구조화 · 분석과 규칙으로 이어지는 단계 네 개와, 웹을 다듬는 갈래 두 개를 GitHub 마일스톤으로 나눠 진행합니다.

| 순서 | 마일스톤 | 끝나는 조건 | 먼저 끝나야 하는 것 |
| --- | --- | --- | --- |
| 1 | 1단계: PINProof 확장프로그램 기능 개선 | 담기 → 에이전트 전달(프롬프트 · 보내기) → 검수 → 보관 흐름이 불편 없이 이어짐 | 없음 |
| 1' | 웹 1: 소개 페이지와 PINProof Archive 관리 | 소개 페이지만 보고 확장프로그램 설치까지 가고 셀프호스팅 서버가 있음을 알 수 있으며, Archive 에서 보관 항목을 프로젝트별로 찾아 열람 · 관리함(#63) | 없음 |
| 2 | 2단계: PINProof 서버와 넘긴 항목 수집 | 빈 환경에서 Docker 로 PINProof 서버를 띄우고, 확장프로그램에서 호스트를 연결해 넘긴 항목(메모 원문 · 기대 · 대상)을 보내고, MCP 로 에이전트가 조회하기까지 한 번에 이어짐(#10, 결정은 문서 목차의 "넘긴 항목의 원문 수집") | 1단계 |
| 3 | 3단계: 처리 결과 수집과 항목 구조화 | 항목 md 하나로 DB 행을 만들 수 있는 v2 형식을 확장프로그램 · 에이전트 · Archive 가 함께 쓰고, 처리 · 승인 · 반려와 선택 사항인 스크린샷도 같은 `uid` 로 서버에 보냄(승인 · 반려는 #120, 원인 요약과 적용한 규칙은 #33 · #11 로 먼저 넣음, 나머지는 #33, 설계안 `todo/plan-db-ready-items.md`) | 2단계 |
| 4 | 4단계: MCP 로 분석 실험과 규칙 만들기 | MCP 로 에이전트와 쌓인 데이터의 분류 · 패턴을 실험해 기준(#9)을 찾고, 스킬 · 훅으로 만들어 적용한 뒤 재발이 줄었는지 확인(#11) | 3단계, 데이터가 충분히 쌓임 |
| 4' | 웹 2: 검증된 분석을 화면으로 | 4단계에서 쓸모가 확인된 분석을 화면으로 보여 줌. 서버 화면에 둘지 Archive 에 둘지는 그때 정함(#64) | 4단계 |

- **버전**: 확장프로그램 · 소개 페이지 · PINProof Archive · PINProof 서버는 따로 버전을 매깁니다. 확장프로그램과 서버는 3단계(v2 형식), 소개 페이지와 PINProof Archive 는 웹 1 이 닫힐 때 1.0.0 을 냅니다. 기준과 시점은 [새 버전 내기](docs/guides/release.md) 에 있습니다. 에이전트는 PR 을 병합한 뒤 그 변경이 문서의 "언제 내는가" 에 해당하면 어느 대상의 몇 버전을 낼지 사용자에게 제안하고, 태그는 승인을 받은 뒤에 올립니다.
- **작업 연결**: 로드맵 단계에 속하는 이슈와 PR 은 그 마일스톤에 붙입니다. 릴리스 · CI · 문서 · 의존성 같은 유지보수 작업은 붙이지 않아도 됩니다(검사로 강제하지 않습니다).
- **단계 순서**: 데이터는 시간이 지나야 쌓이므로 수집(2단계)을 먼저 하고, 형식 정리(3단계)와 분석(4단계)은 뒤에 합니다. 수집은 지금 항목 md 의 `uid` 로 같은 항목의 사건을 잇고, 3단계의 처리 결과 수집도 같은 `uid` 를 씁니다.
- **로컬 퍼스트**: 확장프로그램 · 웹 · 공용 패키지는 [넘긴 항목의 원문 수집](docs/decisions/collection.md) 이 정한 수집(사용자가 연결한 자기 PINProof 서버로만 보내고, Archive 는 거기서 읽기만 함) 말고는 외부로 데이터를 보내지 않습니다. `fetch` · `XMLHttpRequest` · `sendBeacon` · `WebSocket` 같은 호출은 `.github/scripts/check-local-first.mjs` 의 허용 목록에 이유와 함께 올려야 PR 검사(`check`)를 통과합니다(`npm run check:local-first`).
- **수집을 넣을 때(2단계)**: 기본은 미연결이고, 사용자가 호스트 주소와 토큰을 넣고 전송을 켠 경우에만 그 서버로 보냅니다. 보내는 필드와 보내지 않는 필드(URL 도메인 · 소스 경로 · HTML · 프로젝트 경로, 스크린샷은 3단계의 선택 사항)는 [넘긴 항목의 원문 수집](docs/decisions/collection.md) 을 따르고, 필드를 바꾸면 그 문서부터 고칩니다. 보내는 코드는 `apps/extension/lib/collect.ts` 한 곳에 둡니다.

## 실행과 검증

```bash
npm install                   # 전체 워크스페이스 의존성 설치
npm run dev:web               # 웹사이트 개발 서버 (Vite)
npm run dev:ext               # 크롬 확장프로그램 개발 모드 (WXT)
npm run build:web             # 웹사이트 프로덕션 빌드
npm run build:ext             # 크롬 확장프로그램 빌드
npm run compile               # 전체 타입 검사
npm test                      # 전체 단위 테스트 (Vitest)
npm run check:local-first     # 외부 전송 코드 검사 (허용 목록 밖의 전송을 막음)
npm run format:check          # 코드 형식 검사 (고치기는 npm run format)
npm run check:docs            # 문서 링크 · 경로 · 틀 검사
npm run rename:brand -- <새 이름>  # 제품 이름 바꾸기 (--dry-run 으로 먼저 확인)
npm run runner -- install-host  # 러너를 Chrome 에 등록 (update-pinproof 가 함께 함)
npm run server                # PINProof 서버 켜기 (처음이면 토큰을 만들어 보여 줌)
docker build -f apps/server/Dockerfile -t pinproof-server .  # 서버 이미지 빌드 (설치는 docs/guides/server.md)
```

## 프로젝트 규칙

| 영역 | 규칙 | 이유 |
| --- | --- | --- |
| UI (글꼴) | `Paperlogy`(오프라인 woff2 포함)를 기본 산세리프 글꼴로 사용 | 확장프로그램과 웹사이트의 브랜드 타이포그래피 일관성 유지 |
| UI (테마와 색상) | `packages/shared/tokens.css` 기반 무채색 잉크(`--ink-rgb`)·종이(`--paper-rgb`)·면(`--surface-rgb`) 축만 사용 | PINProof의 흑백 티켓 미학과 라이트·다크 대비 원칙 유지 |
| UI (면과 경계) | 모든 카드·버튼·입력·배지 모서리를 `2px` 티켓 감각으로 통일 | 확장프로그램 사이드 패널의 티켓 UI 정체성 계승 |
| UI (Archive 구성요소) | PINProof Archive 화면은 `@haekii-studio/ui-react` 로 만들고, 색 · 모서리 · 글꼴은 `apps/web/src/app/theme/archive.css` 의 `pinproof` 테마 한 곳에서 맞춤. 소개 페이지에는 쓰지 않음 | 접근성 동작을 직접 만들지 않으면서 위의 무채색 · 2px · 글꼴 규칙을 지킴 |
| UI (구성) | 화면은 꼭 필요한 요소만으로 간결하게 구성하고, 사용법은 버튼 · 배치 · 강조 같은 UI 구성요소로 드러나게 함. 사용법을 설명하는 안내 문구나, 화면에서 이미 보이는 상태를 다시 적는 태그는 덧붙이지 않음. 예외는 빈 상태의 한 문장과 되돌릴 수 없는 행동의 확인 문구 | 사용자가 설명 없이 화면만 보고 쓸 수 있어야 하고, 덧붙인 설명은 화면을 무겁게 하며 UI 가 바뀌면 함께 낡음 |
| UI (모션·배경) | 온보딩 페이지 배경에 불투명(matte/frosted) 질감의 살아 움직이는 무채색 배경 그래픽을 허용 (`prefers-reduced-motion` 존중) | 제품 소개 페이지의 시각적 몰입감과 브랜드 개성 표현 |
| 구조 (코드 형식) | TS · TSX · CSS 를 고친 뒤 `npm run format` 으로 맞춤. Claude Code 로 고친 파일은 `.claude/hooks/format.mjs` 가 바로 맞추고, 어긋나면 PR 검사(`check`)가 실패함. CSS 규칙 하나를 한 줄에 몰아 쓰지 않음(형식의 정본은 `.prettierrc`) | 사람이 읽고 고치기 쉽게, 편집기의 저장 시 정리와 같은 모양으로 |
| 구조 (문서) | 문서는 `docs/` 의 네 폴더 가운데 성격에 맞는 곳에 두고 목차와 요약 표를 따름. 숫자 · 이름은 다시 적지 않고 정본 상수 파일을 가리킴. 문서를 옮기면 가리키던 스킬 · 여정 · 워크플로 주석도 함께 고침 | 하네스와 에이전트 규칙이 문서 위치에 기대고, 같은 값이 여러 곳에 적히면 하나만 고쳐져 어긋남 |
| 구조 (데이터 소유) | `apps/web`은 별도 백엔드 없이 순수 SPA + File System Access API로 로컬 `.pinproof/` 폴더를 직접 읽고 관리. 확장프로그램은 사용자가 주소 · 토큰을 넣어 연결한 자기 PINProof 서버(`apps/server`)로만 넘긴 항목의 원문과 검수 판정 · 원인 요약 · 적용한 규칙의 이름과 버전을 보냄(기본 미연결). 고친 내용은 에이전트가 그 서버의 MCP(`record_fix`)로 남김. PINProof Archive 는 같은 방식으로 연결한 서버에서 쌓인 넘김을 읽기만 함 | 데이터는 사용자의 컴퓨터와 그 팀이 띄운 서버 밖으로 나가지 않는 PINProof의 로컬 퍼스트 철학 유지 |
