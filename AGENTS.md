# PinProof

개발 중인 웹 화면에서 AI 에이전트가 놓친 UI·UX 디테일, 데이터 정합성, 버그를 증거(요소·영역·텍스트·네트워크·스크린샷)와 함께 카테고리별로 기록하고, AI 에이전트가 이슈 단위로 묶어 처리한 뒤 아카이빙하는 도구입니다.

## 저장소 구성

모노레포(npm workspaces)로 Chrome 확장프로그램과 웹사이트를 함께 관리합니다.

| 경로 | 역할 |
| --- | --- |
| `apps/extension` | WXT + React 19 + TypeScript 기반 PinProof Chrome 확장프로그램 |
| `apps/web` | 소개(온보딩) 페이지와 PinProof Archive (React 19 · Vite · TanStack Router/Query · Tailwind CSS v4 · FSD) |
| `packages/shared` | `.pinproof/` 도메인 타입, 마크다운 파서·렌더러, 무채색 디자인 토큰(`tokens.css`), `Paperlogy` 폰트 자산 |

## 명칭

| 대상 | 이름 | 한글 이름(필요할 때만) |
| --- | --- | --- |
| 제품 전체 | PinProof | 핀프루프 |
| `apps/extension` | PinProof 확장프로그램 | 핀프루프 확장프로그램 |
| `apps/web`의 `/archive` | PinProof Archive | 핀프루프 아카이브 |
| `apps/web`의 `/` | 소개 페이지 | — |

화면 문구와 문서는 영문 이름을 기본으로 쓰고, `Pinproof`처럼 대소문자를 바꿔 쓰지 않습니다.

## 실행과 검증

```bash
npm install                   # 전체 워크스페이스 의존성 설치
npm run dev:web               # 웹사이트 개발 서버 (Vite)
npm run dev:ext               # 크롬 확장프로그램 개발 모드 (WXT)
npm run build:web             # 웹사이트 프로덕션 빌드
npm run build:ext             # 크롬 확장프로그램 빌드
npm run compile               # 전체 타입 검사
npm test                      # 전체 단위 테스트 (Vitest)
```

## 프로젝트 규칙

| 영역 | 규칙 | 이유 |
| --- | --- | --- |
| UI (글꼴) | `Paperlogy`(오프라인 woff2 포함)를 기본 산세리프 글꼴로 사용 | 확장프로그램과 웹사이트의 브랜드 타이포그래피 일관성 유지 |
| UI (테마와 색상) | `packages/shared/tokens.css` 기반 무채색 잉크(`--ink-rgb`)·종이(`--paper-rgb`)·면(`--surface-rgb`) 축만 사용 | PinProof의 흑백 티켓 미학과 라이트·다크 대비 원칙 유지 |
| UI (면과 경계) | 모든 카드·버튼·입력·배지 모서리를 `2px` 티켓 감각으로 통일 | 확장프로그램 사이드 패널의 티켓 UI 정체성 계승 |
| UI (모션·배경) | 온보딩 페이지 배경에 불투명(matte/frosted) 질감의 살아 움직이는 무채색 배경 그래픽을 허용 (`prefers-reduced-motion` 존중) | 제품 소개 페이지의 시각적 몰입감과 브랜드 개성 표현 |
| 구조 (데이터 소유) | `apps/web`은 별도 백엔드 없이 순수 SPA + File System Access API로 로컬 `.pinproof/` 폴더를 직접 읽고 관리 (샘플 데이터 체험 모드 병행) | 외부로 데이터를 전송하지 않는 PinProof의 로컬 퍼스트 철학 유지 |
