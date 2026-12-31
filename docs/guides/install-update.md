# 설치 · 업데이트

PINProof 확장프로그램을 Chrome 에 설치하고 새 버전으로 바꾸는 절차, 그리고 에이전트에 바로 보내기 위한 러너 등록 절차입니다. 설치 방법은 두 가지입니다.

| 방법 | 쓰는 경우 | 에이전트에 바로 보내기 |
| --- | --- | --- |
| 릴리스 zip | 확장프로그램만 쓸 때 | 러너가 들어 있지 않음. 저장소를 받아 [러너만 등록](#러너만-등록하기)하면 씀 |
| 소스 빌드 | 저장소를 받아 최신 `main` 을 쓸 때 | 빌드할 때 러너도 함께 등록 |

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `.claude/skills/update-pinproof/scripts/update-local.mjs`(소스 빌드 · 러너 등록), `.claude/skills/update-pinproof/SKILL.md`(에이전트가 따르는 절차), `apps/runner/bin/pinproof-runner.mjs`(`install-host`), `.github/workflows/release.yml`(zip 만들기), `apps/extension/lib/build.ts`(새 빌드 알아보기) |
| 값의 정본 | 필요한 Node 버전은 `apps/runner/package.json` 의 `engines`, 빌드 폴더는 `update-local.mjs` 의 `out`, Chrome 등록 이름과 확장 ID 는 `apps/runner/src/protocol.mjs` |
| 검증 | `update-local.mjs` 가 빌드한 manifest 의 버전 · 커밋을 소스와 대조함, `apps/runner/test/native.test.mjs`(등록 파일 · 실행 파일), 패널 맨 아래의 버전 표시, 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/apply-build.mjs` |

## 릴리스 zip

### 설치

1. [최신 릴리스](https://github.com/haekii-studio/pinproof/releases/latest)에서 `pinproof-<버전>.zip`을 내려받습니다
2. PINProof 전용 폴더를 새로 만들고 그 안에 압축을 풉니다. Chrome이 이 폴더를 계속 읽으므로 지우거나 옮기지 않을 위치에 만듭니다
   - `manifest.json`이 전용 폴더 바로 아래에 있어야 합니다. macOS처럼 압축을 풀 때 `pinproof-<버전>` 폴더가 따로 생기면, 그 안의 파일을 모두 전용 폴더로 옮깁니다
3. Chrome에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다
4. **압축해제된 확장 프로그램 로드**를 눌러 2번의 폴더를 고릅니다
5. 퍼즐 아이콘에서 PINProof를 고정합니다

설치한 버전은 사이드 패널 맨 아래에 표시됩니다.

### 새 버전으로 갱신

새 zip은 자동으로 내려받지 않습니다. 직접 내려받아 전용 폴더의 내용을 모두 새 버전의 파일로 바꾼 뒤(`manifest.json`의 위치는 설치할 때와 같습니다), [업데이트](#업데이트-버튼)를 누릅니다.

## 소스 빌드

Node.js 22.12 이상이 필요합니다. 저장소를 받은 폴더의 루트에서 실행합니다.

```bash
node .claude/skills/update-pinproof/scripts/update-local.mjs
```

`main` 브랜치에서, 커밋하지 않은 변경이 없을 때만 동작합니다. 최신 `main` 받기, 필요할 때의 `npm ci`, 빌드, 빌드 결과의 버전과 커밋 확인, 러너 등록(`install-host`)까지 한 번에 합니다. Claude Code 에서는 "PINProof 업데이트해줘" 라고 하면 update-pinproof 스킬이 같은 일을 합니다.

빌드 결과는 `apps/extension/.output/chrome-mv3` 에 생깁니다.

- **처음 빌드했으면**: `chrome://extensions` 에서 개발자 모드를 켜고 **압축해제된 확장 프로그램 로드** 로 출력된 폴더를 고른 뒤, 퍼즐 아이콘에서 PINProof 를 고정합니다
- **업데이트했으면**: 패널에서 [업데이트](#업데이트-버튼)를 누릅니다. 패널을 다시 열어 맨 아래의 버전이 출력된 `새 빌드` 와 같은지 봅니다

이 폴더는 빌드할 때마다 바뀌므로, 확장프로그램만 쓸 때는 저장소 밖의 폴더에 푼 릴리스 zip 을 씁니다.

## 업데이트 버튼

Chrome 이 읽는 폴더에 새 빌드가 있거나 연결한 프로젝트의 처리 절차가 옛 버전이면 패널 맨 아래의 버전 옆에 **업데이트** 버튼이 나타납니다. 누르면 필요한 것이 모두 최신으로 바뀝니다.

새 빌드가 있으면 확장프로그램이 새 빌드로 다시 켜지고, 열어 둔 개발 화면 탭이 새로고침됩니다. 패널은 닫히므로 툴바의 PINProof 아이콘을 눌러 다시 엽니다. 연결한 폴더와 담은 항목은 남아 있고, [폴더 다시 연결] 이 나오면 한 번 누릅니다. 폴더가 이어지면 처리 절차도 마저 바뀝니다. 처리 절차만 옛 버전이면 패널을 닫지 않고 바로 바꿉니다.

저장이 끝나지 않은 항목이나 작성 중인 메모가 있으면 다시 켜지 않고 이유를 보여줍니다. 자세한 동작은 [업데이트](../features/apply-build.md)에 있습니다.

버튼이 나타나지 않으면 패널을 닫았다가 다시 엽니다. 이 버튼이 없던 버전에서 처음 올릴 때도 같습니다. 그래도 없으면 `chrome://extensions` 의 PINProof 카드에서 새로고침 버튼을 누르고, 열어 둔 개발 화면 탭도 새로고침합니다.

## 에이전트 연결

러너를 등록해 두면 패널에서 폴더를 연결할 때 **에이전트도 연결** 체크박스가 보입니다. 켜 둔 채 연결하면 이후에는 카테고리의 보내기 버튼만 누르면 됩니다. 이미 연결한 폴더는 패널 오른쪽 아래 [에이전트 연결] 을 누릅니다. 처리할 에이전트 CLI(기본 `claude`)는 미리 설치하고 로그인해 둡니다.

등록 뒤 Chrome 을 다시 켤 필요는 없습니다. 동작 원리는 [러너](../architecture/runner.md)에 있습니다. 지금은 macOS · Linux 만 지원합니다.

### 러너만 등록하기

릴리스 zip 으로 설치했거나 빌드 없이 러너만 다시 등록하려면, 저장소 루트에서 실행합니다.

```bash
npm run runner -- install-host
```

등록할 때의 `node` 와 `PATH` 를 기억하므로, 저장소 폴더를 옮겼거나 Node 를 바꿨으면 다시 실행합니다. 등록을 지우려면 `npm run runner -- uninstall-host` 를 실행합니다.
