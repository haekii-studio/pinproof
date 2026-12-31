# PINProof

개발 중인 화면에서 AI 에이전트가 놓친 UI·UX 디테일과 화면 버그를 **증거와 함께 담아** 프로젝트 폴더(`.pinproof/`)에 쌓고, 에이전트에게 넘겨 고치게 한 뒤 직접 확인해 검수하는 Chrome 확장프로그램입니다.

![PINProof 데모: 요소 · 영역을 담고 프롬프트를 복사하는 흐름](docs/images/pinproof-demo.gif)

- **담기**: 요소(`↑↓←→`로 부모 · 자식 이동) · 텍스트 · 영역을 페이지 위 툴바로 담습니다
- **증거**: 스크린샷, selector, React 컴포넌트 이름과 소스 위치(`src/App.tsx:238`)가 항목에 함께 기록됩니다
- **넘기기**: 카테고리별로 쌓인 항목을 **프롬프트 복사**나 `/pinproof UI·UX 개선`으로 넘기고, 에이전트를 연결해 두면 **보내기**로 바로 처리를 맡깁니다
- **검수**: 에이전트가 `status: 완료`를 남기면 패널에 담을 때 화면이 보이고, [페이지로 이동] 으로 그 화면을 직접 확인해 승인하거나 반려합니다
- **보관**: 승인한 항목은 보관함으로 옮기고, 반려한 항목은 이유와 함께 대기로 돌립니다
- **로컬 퍼스트**: 모든 기록은 내 컴퓨터의 `.pinproof/`에 저장됩니다. 팀이 띄운 [PINProof 서버](docs/architecture/server.md)를 직접 연결한 경우에만, 넘긴 항목의 원문(메모 · 기대 · 담은 대상의 글자)과 검수 결과 · 원인 요약 · 적용한 규칙의 이름과 버전을 그 서버로 보냅니다. 에이전트에 서버의 MCP 를 연결하면 에이전트가 고친 내용(수정 요약 · 바뀐 값)도 남길 수 있습니다. 기본은 미연결이고 주소 · 스크린샷 · 소스 위치는 보내지 않습니다

## 흐름

![PINProof 흐름: 담기 → 넘기기 → 처리 → 검수 → 판정 · 보관](docs/architecture/images/workflow.png)

단계마다 바뀌는 파일과 반려하고 다시 넘기는 길은 [항목 하나의 순환](docs/architecture/workflow.md)에 있습니다.

## 설치

1. [최신 릴리스](https://github.com/haekii-studio/pinproof/releases/latest)에서 `pinproof-<버전>.zip`을 내려받습니다
2. PINProof 전용 폴더를 새로 만들고 그 안에 압축을 풉니다. Chrome이 이 폴더를 계속 읽으므로 지우거나 옮기지 않을 위치에 만듭니다
   - `manifest.json`이 전용 폴더 바로 아래에 있어야 합니다. macOS처럼 압축을 풀 때 `pinproof-<버전>` 폴더가 따로 생기면, 그 안의 파일을 모두 전용 폴더로 옮깁니다
3. Chrome에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다
4. **압축해제된 확장 프로그램 로드**를 눌러 2번의 폴더를 고릅니다
5. 퍼즐 아이콘에서 PINProof를 고정합니다

설치한 버전은 사이드 패널 맨 아래에 표시됩니다.

새 버전으로 갱신, 소스에서 빌드, 에이전트에 바로 보내기 위한 연결은 [문서](docs/README.md)의 "설치 · 업데이트" 에 있습니다.

## 빠른 시작

1. 개발 중인 앱(`http://localhost:포트`)에서 PINProof 아이콘(`Alt+Shift+B`)으로 사이드 패널을 엽니다
2. **프로젝트 폴더 연결**로 앱의 저장소 루트를 고릅니다. `.pinproof/`는 `.git/info/exclude`에 들어가 커밋되지 않습니다
3. 화면 아래 툴바에서 모드를 고르고 문제 지점을 선택한 뒤, 한 줄 메모를 쓰고 `Enter`를 눌러 담습니다

   | 모드 | 단축키 | 담기는 것 |
   |---|---|---|
   | 요소 | `Alt+Shift+E` | 고른 요소와 컴포넌트 · 소스 위치 |
   | 텍스트 | `Alt+Shift+T` | 드래그한 글자 |
   | 영역 | `Alt+Shift+R` | 사각형 안의 화면과 요소 목록 |

4. Claude Code에서 처리합니다. 다른 에이전트에는 패널의 **프롬프트 복사**를 붙여 넣습니다

   ```text
   /pinproof                  # 대기 항목을 카테고리별로 보기
   /pinproof UI·UX 개선       # 그 카테고리의 대기 항목 처리
   /pinproof 13 14            # 13 · 14번 항목만 처리
   ```

   `/pinproof` 커맨드는 한 번만 설치하면 어느 프로젝트에서나 쓸 수 있습니다(설치 명령은 [문서](docs/README.md)의 "사용 안내").

## PINProof Archive (웹)

`apps/web`은 보관된 항목을 모아 보는 웹사이트입니다. 따로 띄울 백엔드 없이 브라우저에서 `.pinproof/` 폴더를 직접 읽고, 연결한 PINProof 서버에 쌓인 넘김도 함께 보여 줍니다.

PINProof 서버를 띄웠으면 서버 주소(`http://localhost:8787`)에서 바로 열립니다. 서버 없이 보거나 개발할 때는 따로 켭니다.

```bash
npm run dev:web   # http://localhost:4420
```

![PINProof 소개 페이지](docs/images/web-onboarding.png)

![PINProof Archive 대시보드](docs/images/web-archive-dashboard.png)

## 문서

사용 안내, 설치 · 업데이트, 동작 원리, 결정 기록, 기여 흐름, 릴리스 절차는 [문서 목차](docs/README.md)에서 찾아갑니다.

## 저장소 구성

| 경로 | 역할 |
|---|---|
| `apps/extension` | Chrome 확장프로그램 (WXT · React 19) |
| `apps/web` | 소개 페이지와 PINProof Archive (Vite · TanStack Router, Archive 화면은 [Haekii UI](https://ui.haekii.org)) |
| `apps/runner` | 패널의 보내기를 받아 에이전트를 실행하는 러너 (Node, 시제품) |
| `packages/shared` | `.pinproof/` 타입, 마크다운 파서 · 렌더러, 디자인 토큰, 글꼴 |

## 라이선스

PINProof의 코드는 [MIT 라이선스](LICENSE)로 배포합니다. 함께 들어 있는 Paperlogy 글꼴에는 [SIL Open Font License 1.1](packages/shared/fonts/OFL.txt)이 적용됩니다.
