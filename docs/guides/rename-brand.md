# 제품 이름 바꾸기

제품 이름(지금 PINProof)을 바꾸는 절차입니다. 코드의 화면 문구는 상수 하나를 따르고, 문서 · 주석 · 테스트에 적힌 이름은 스크립트가 한 번에 바꿉니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `packages/shared/src/brand.mjs`(상수 `BRAND` · `ARCHIVE_NAME`), `.github/scripts/rename-brand.mjs`, `apps/web/vite.config.ts`(`index.html` 의 `%BRAND%`), `apps/extension/wxt.config.ts`(매니페스트 이름) |
| 값의 정본 | 이름은 `packages/shared/src/brand.mjs` 의 `BRAND`. 바꾸지 않는 식별자 규칙은 `.github/scripts/rename-brand.mjs` 의 머리 주석 |
| 검증 | `npm run rename:brand -- <새 이름> --dry-run` 으로 바뀔 곳 확인, 바꾼 뒤 타입 검사 · 단위 테스트 · 문서 검사 · 웹과 확장프로그램 빌드, 패널 · 소개 페이지 · Archive 화면의 이름 |

## 어디서 이름을 쓰는가

| 위치 | 이름을 얻는 방법 |
| --- | --- |
| 확장프로그램 패널 · 툴바 · 알림, 매니페스트 이름 · 단축키 설명 | `BRAND` 상수 |
| WORKFLOW.md(연결한 프로젝트에 쓰는 처리 절차), `.git/info/exclude` 블록 제목 | `BRAND` 상수. 이름이 바뀌면 `WORKFLOW_VERSION` 도 올라 패널에 [업데이트] 가 뜸 |
| 러너 도움말 · 알림 · Chrome 등록 설명 | `BRAND` 상수(러너는 `brand.mjs` 를 상대 경로로 가져옴) |
| 소개 페이지 · PINProof Archive 화면 | `BRAND` · `ARCHIVE_NAME` 상수 |
| 웹 `index.html` 의 제목 · 설명 | `%BRAND%` 자리를 빌드할 때 채움 |
| 문서 · README · AGENTS.md · 스킬 · 코드 주석 · 테스트, 확장프로그램 HTML 의 `<title>` | 글자 그대로. 아래 스크립트가 바꿈 |

다음은 이름이 아니라 식별자라 바꾸지 않습니다. 바꾸면 사용자 프로젝트의 폴더 · 명령 · 설치가 끊깁니다.

- 소문자 `pinproof`: `.pinproof/` 폴더, `@pinproof/*` 패키지, `/pinproof` 명령, `pinproof-runner`, 네이티브 호스트 `dev.pinproof.runner`, 저장소 이름, 릴리스 파일 `pinproof-<버전>.zip`
- 코드 이름: `usePinProof` 처럼 앞뒤에 영문 · 숫자 · `_` 가 붙은 이름

## 순서

1. 새 브랜치에서 바뀔 곳을 먼저 봅니다.

   ```bash
   npm run rename:brand -- PINProof --dry-run
   ```

2. 실제로 바꿉니다. `brand.mjs` 의 `BRAND`, 문서 · 주석 · 테스트의 이름이 바뀌고 `WORKFLOW_VERSION` 이 하나 오릅니다.

   ```bash
   npm run rename:brand -- PINProof
   ```

3. 그림을 다시 그립니다. `docs/architecture/images/*.html` 이 바뀌었으면 PNG 를 다시 만듭니다(`node .github/scripts/render-diagram.mjs <그림.html>`). README 의 데모 GIF 처럼 화면을 찍은 이미지는 다시 찍어야 바뀝니다.
4. 검사하고 PR 을 올립니다. 처리 절차의 내용이 바뀌었으므로 `workflow.test.ts` 가 알려 주는 해시를 `apps/extension/lib/templates.ts` 의 `SHIPPED_HASHES` 에 더합니다.

   ```bash
   npm run compile && npm test && npm run check:docs && npm run build:web && npm run build:ext
   ```

5. 병합한 뒤 [새 버전 내기](release.md)의 기준으로 세 대상의 버전을 정합니다. 화면 문구가 바뀌므로 셋 모두 해당합니다.

저장소 밖에 적힌 이름(GitHub 저장소 설명, 이미 공개한 릴리스 제목, 사용자 프로젝트에 남은 옛 WORKFLOW.md)은 스크립트가 바꾸지 않습니다. WORKFLOW.md 는 사용자가 패널의 [업데이트] 를 누르면 바뀝니다.
