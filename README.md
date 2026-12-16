# PinProof

개발 중인 화면에서 AI 에이전트가 놓친 버그 · 데이터 불일치 · UI 디테일을 **증거와 함께 담아** 프로젝트 폴더(`.pinproof/`)에 쌓고, Claude Code가 `/pinproof`로 한 건씩 처리하게 하는 Chrome 확장프로그램입니다.

![PinProof 데모: 요소 · 영역 · 네트워크를 담고 프롬프트를 복사하는 흐름](docs/images/pinproof-demo.gif)

- **담기**: 요소(`↑↓←→`로 부모 · 자식 이동) · 텍스트 · 영역 · 지금 화면의 API 호출을 페이지 위 툴바로 담습니다
- **증거**: 스크린샷, selector, React 컴포넌트 이름과 소스 위치(`src/App.tsx:238`), API 응답 앞부분이 항목에 함께 기록됩니다
- **넘기기**: 카테고리별로 쌓인 항목을 `/pinproof 데이터 정합성`이나 **프롬프트 복사**로 에이전트에게 넘깁니다
- **검수**: 에이전트가 `status: 완료`를 남기면 패널이 같은 자리를 다시 찍고, 수정 전후 화면을 비교해 승인하거나 반려합니다
- **보관**: 승인한 항목은 보관함으로 옮기고, 반려한 항목은 이유와 함께 대기로 돌립니다
- **로컬 전용**: 모든 기록은 내 컴퓨터의 `.pinproof/`에만 저장되고 외부로 전송되지 않습니다

## 설치

1. [최신 릴리스](https://github.com/haekii-studio/pinproof/releases/latest)에서 `pinproof-<버전>.zip`을 내려받습니다
2. PinProof 전용 폴더를 새로 만들고 그 안에 압축을 풉니다. Chrome이 이 폴더를 계속 읽으므로 지우거나 옮기지 않을 위치에 만듭니다
   - `manifest.json`이 전용 폴더 바로 아래에 있어야 합니다. macOS처럼 압축을 풀 때 `pinproof-<버전>` 폴더가 따로 생기면, 그 안의 파일을 모두 전용 폴더로 옮깁니다
3. Chrome에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다
4. **압축해제된 확장 프로그램 로드**를 눌러 2번의 폴더를 고릅니다
5. 퍼즐 아이콘에서 PinProof를 고정합니다

설치한 버전은 사이드 패널 맨 아래에 표시됩니다.

### 새 버전으로 갱신

자동으로 갱신되지 않습니다. 새 zip을 내려받아 전용 폴더의 내용을 모두 새 버전의 파일로 바꾼 뒤(`manifest.json`의 위치는 설치할 때와 같습니다), `chrome://extensions`의 PinProof 카드에서 새로고침 버튼을 누릅니다.

### 소스에서 빌드 (개발용)

Node.js 22.12 이상이 필요합니다.

```bash
npm install
npm run build:ext
```

빌드 결과는 `apps/extension/.output/chrome-mv3`에 생깁니다. 이 폴더를 로드해 두면 빌드할 때마다 쓰고 있는 확장프로그램의 파일도 바뀌므로, 평소에는 저장소 밖의 폴더에 푼 릴리스를 사용합니다.

## 빠른 시작

1. 개발 중인 앱(`http://localhost:포트`)에서 PinProof 아이콘(`Alt+Shift+B`)으로 사이드 패널을 엽니다
2. **프로젝트 폴더 연결**로 앱의 저장소 루트를 고릅니다. `.pinproof/`는 `.git/info/exclude`에 들어가 커밋되지 않습니다
3. 화면 아래 툴바에서 모드를 고르고 문제 지점을 선택한 뒤, 한 줄 메모를 쓰고 `Enter`를 눌러 담습니다

   | 모드 | 단축키 | 담기는 것 |
   |---|---|---|
   | 요소 | `Alt+Shift+E` | 고른 요소와 컴포넌트 · 소스 위치 |
   | 텍스트 | `Alt+Shift+T` | 드래그한 글자 |
   | 영역 | `Alt+Shift+R` | 사각형 안의 화면과 요소 목록 |
   | 네트워크 | `Alt+Shift+N` | 지금 화면의 API 호출(상태 · 크기 · 응답 앞 500자) |

4. Claude Code에서 처리합니다. 다른 에이전트에는 패널의 **프롬프트 복사**를 붙여 넣습니다

   ```text
   /pinproof                  # 대기 항목을 카테고리별로 보기
   /pinproof 데이터 정합성     # 그 카테고리의 대기 항목 처리
   /pinproof 13 14            # 13 · 14번 항목만 처리
   ```

   `/pinproof` 커맨드는 [한 번만 설치](docs/guide.md#pinproof-커맨드-설치-한-번만)하면 어느 프로젝트에서나 쓸 수 있습니다.

## PinProof Archive (웹)

`apps/web`은 보관된 항목을 모아 보는 웹사이트입니다. 서버 없이 브라우저에서 `.pinproof/` 폴더를 직접 읽고, 폴더가 없어도 샘플 데이터로 둘러볼 수 있습니다.

```bash
npm run dev:web   # http://localhost:4420
```

![PinProof 소개 페이지](docs/images/web-onboarding.png)

![PinProof Archive 대시보드](docs/images/web-archive-dashboard.png)

## 더 알아보기

- [사용 안내](docs/guide.md): 카테고리 관리, 배포 주소에서 쓰기, 데이터 정합성 점검 스킬, 저장 구조, 개발 · 테스트
- [새 버전 내기](docs/release.md): 버전을 올리는 기준, 태그를 올리는 순서, 실패했을 때 다시 시도하는 방법
- [기여 흐름](docs/contributing.md): 이슈 · 브랜치 · 커밋 · PR 규칙과 병합까지의 GitHub Flow
- [설계 문서](todo/pinproof-design.md)

## 저장소 구성

| 경로 | 역할 |
|---|---|
| `apps/extension` | Chrome 확장프로그램 (WXT · React 19) |
| `apps/web` | 소개 페이지와 PinProof Archive (Vite · TanStack Router) |
| `packages/shared` | `.pinproof/` 타입, 마크다운 파서 · 렌더러, 디자인 토큰, 글꼴 |

## 라이선스

PinProof의 코드는 [MIT 라이선스](LICENSE)로 배포합니다. 함께 들어 있는 Paperlogy 글꼴에는 [SIL Open Font License 1.1](packages/shared/fonts/OFL.txt)이 적용됩니다.
