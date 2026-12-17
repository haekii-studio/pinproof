# PinProof

개발 중인 웹 화면에서 AI 에이전트가 놓친 UI·UX 디테일과 화면 버그를 증거(요소·영역·텍스트·스크린샷)와 함께 카테고리별로 기록하고, AI 에이전트가 이슈 단위로 묶어 처리한 뒤 아카이빙하는 도구입니다.

## 저장소 구성

모노레포(npm workspaces)로 Chrome 확장프로그램과 웹사이트를 함께 관리합니다.

| 경로 | 역할 |
| --- | --- |
| `apps/extension` | WXT + React 19 + TypeScript 기반 PinProof Chrome 확장프로그램 |
| `apps/web` | 소개(온보딩) 페이지와 PinProof Archive (React 19 · Vite · TanStack Router/Query · Tailwind CSS v4 · FSD) |
| `apps/runner` | 패널의 [보내기] 를 받아 고른 에이전트를 내 컴퓨터에서 실행하는 러너 (의존성 없는 Node 스크립트, 시제품) |
| `packages/shared` | `.pinproof/` 도메인 타입, 마크다운 파서·렌더러, 무채색 디자인 토큰(`tokens.css`), `Paperlogy` 폰트 자산 |

## 명칭

| 대상 | 이름 | 한글 이름(필요할 때만) |
| --- | --- | --- |
| 제품 전체 | PinProof | 핀프루프 |
| `apps/extension` | PinProof 확장프로그램 | 핀프루프 확장프로그램 |
| `apps/web`의 `/archive` | PinProof Archive | 핀프루프 아카이브 |
| `apps/web`의 `/` | 소개 페이지 | — |

화면 문구와 문서는 영문 이름을 기본으로 쓰고, `Pinproof`처럼 대소문자를 바꿔 쓰지 않습니다.

## 로드맵

상위 목표는 #8(반복되는 화면 수정 패턴을 에이전트 규칙으로 되돌리기)입니다. GitHub 마일스톤 네 개로 나눠 진행합니다.

| 단계 | 마일스톤 | 끝나는 조건 |
| --- | --- | --- |
| 1 | 1단계: PinProof 확장프로그램 기능 개선 | 담기 → 에이전트 전달 → 수정 전후 검수 → 보관 흐름이 끊기지 않음 |
| 2 | 2단계: 로컬 .pinproof 항목 구조화 | 항목 md 하나로 DB 행을 바로 만들 수 있는 v2 형식을 확장프로그램 · 에이전트 · PinProof Archive 가 함께 씀 (`todo/plan-db-ready-items.md`) |
| 3 | 3단계: 패턴 수집 | 공통 분류(#9)를 정하고, 동의한 사용자의 검수 승인 항목 요약만 서버(SQLite)로 모음(#10) |
| 4 | 4단계: 규칙 생성 · 공유 | 모은 패턴을 스킬 · 훅으로 만들어 적용하고 재발이 줄었는지 확인(#11) |

- **작업 연결**: 로드맵 단계에 속하는 이슈와 PR 은 그 마일스톤에 붙입니다. 릴리스 · CI · 문서 · 의존성 같은 유지보수 작업은 붙이지 않아도 됩니다(검사로 강제하지 않습니다).
- **단계 순서**: 다음 단계는 앞 단계가 만든 형식 위에서 만듭니다. 수집(3단계)은 2단계 v2 형식의 항목 `id` · `reviewed_at` · 처리 이력을 쓰며, v1 형식에서 바로 수집 코드를 만들지 않습니다.
- **로컬 퍼스트**: 3단계 전까지 확장프로그램 · 웹 · 공용 패키지는 외부로 데이터를 보내지 않습니다. `fetch` · `XMLHttpRequest` · `sendBeacon` · `WebSocket` 같은 호출은 `.github/scripts/check-local-first.mjs` 의 허용 목록에 이유와 함께 올려야 PR 검사(`check`)를 통과합니다(`npm run check:local-first`).
- **수집을 넣을 때(3단계)**: 기본은 꺼 두고, 동의한 경우에만, 검수에서 승인된 항목의 요약만 보냅니다. 원본 증거(메모 원문 · URL · 증거 상세 · 이미지 · 수정 파일 경로)는 보내지 않습니다. 이때 README · 웹 FAQ · 아래 "데이터 소유" 규칙의 문구도 함께 고칩니다.

## 실행과 검증

```bash
npm install                   # 전체 워크스페이스 의존성 설치
npm run dev:web               # 웹사이트 개발 서버 (Vite)
npm run dev:ext               # 크롬 확장프로그램 개발 모드 (WXT)
npm run build:web             # 웹사이트 프로덕션 빌드
npm run build:ext             # 크롬 확장프로그램 빌드
npm run compile               # 전체 타입 검사
npm test                      # 전체 단위 테스트 (Vitest)
npm run check:local-first     # 외부 전송 코드 검사 (3단계 전까지)
npm run runner -- install-host  # 러너를 Chrome 에 등록 (update-pinproof 가 함께 함, apps/runner/README.md)
```

## 프로젝트 규칙

| 영역 | 규칙 | 이유 |
| --- | --- | --- |
| UI (글꼴) | `Paperlogy`(오프라인 woff2 포함)를 기본 산세리프 글꼴로 사용 | 확장프로그램과 웹사이트의 브랜드 타이포그래피 일관성 유지 |
| UI (테마와 색상) | `packages/shared/tokens.css` 기반 무채색 잉크(`--ink-rgb`)·종이(`--paper-rgb`)·면(`--surface-rgb`) 축만 사용 | PinProof의 흑백 티켓 미학과 라이트·다크 대비 원칙 유지 |
| UI (면과 경계) | 모든 카드·버튼·입력·배지 모서리를 `2px` 티켓 감각으로 통일 | 확장프로그램 사이드 패널의 티켓 UI 정체성 계승 |
| UI (구성) | 화면은 꼭 필요한 요소만으로 간결하게 구성하고, 사용법은 버튼 · 배치 · 강조 같은 UI 구성요소로 드러나게 함. 사용법을 설명하는 안내 문구나, 화면에서 이미 보이는 상태를 다시 적는 태그는 덧붙이지 않음. 예외는 빈 상태의 한 문장과 되돌릴 수 없는 행동의 확인 문구 | 사용자가 설명 없이 화면만 보고 쓸 수 있어야 하고, 덧붙인 설명은 화면을 무겁게 하며 UI 가 바뀌면 함께 낡음 |
| UI (모션·배경) | 온보딩 페이지 배경에 불투명(matte/frosted) 질감의 살아 움직이는 무채색 배경 그래픽을 허용 (`prefers-reduced-motion` 존중) | 제품 소개 페이지의 시각적 몰입감과 브랜드 개성 표현 |
| 구조 (데이터 소유) | `apps/web`은 별도 백엔드 없이 순수 SPA + File System Access API로 로컬 `.pinproof/` 폴더를 직접 읽고 관리 (샘플 데이터 체험 모드 병행) | 외부로 데이터를 전송하지 않는 PinProof의 로컬 퍼스트 철학 유지 |
