# 새 버전 내기

PINProof 는 대상마다 따로 버전 관리합니다. 확장프로그램은 배포 파일(zip)을 붙인 GitHub 릴리스를 공개하고, 소개 페이지와 PINProof Archive 는 버전 태그만 올립니다. PINProof 서버는 Docker 이미지를 레지스트리에 올리고, 폐쇄망 설치용 이미지 파일을 붙인 릴리스를 공개합니다.

| 대상 | 값의 정본 | 태그 | 결과 |
| --- | --- | --- | --- |
| PINProof 확장프로그램 | `apps/extension/package.json` 의 `version` | `v<버전>` | `pinproof-<버전>.zip` 을 첨부한 [릴리스](https://github.com/haekii-studio/pinproof/releases) |
| 소개 페이지(`/`) | `apps/web/src/shared/config/versions.json` 의 `onboarding` | `onboarding-v<버전>` | 태그만. 푸터에 버전 표시 |
| PINProof Archive(`/archive`) | `apps/web/src/shared/config/versions.json` 의 `archive` | `archive-v<버전>` | 태그만. 사이드바 아래에 버전 표시 |
| PINProof 서버 | 서버 앱의 `package.json` 의 `version` | `server-v<버전>` | `ghcr.io` 의 Docker 이미지와, 아키텍처별 이미지 파일 · `compose.yaml` 을 붙인 릴리스(최신 릴리스로 표시하지 않음) |

`v<버전>` 태그를 올리면 GitHub Actions(`.github/workflows/release.yml`)가 확장프로그램을 빌드하고 릴리스를 공개합니다. 공개한 릴리스의 태그와 첨부 파일은 바꿀 수 없습니다. 웹 태그는 `.github/workflows/web-version.yml` 이 버전과 커밋을 확인하고 빌드만 해 봅니다. README 의 "최신 릴리스" 가 확장프로그램 zip 을 가리켜야 하므로 웹은 릴리스를 만들지 않고, 서버 릴리스는 최신으로 표시하지 않습니다(`server-v*` 태그는 `.github/workflows/server-release.yml`).

Claude Code에서는 "새 버전 내줘"라고 요청하면 `update-pinproof` 스킬이 확장프로그램 순서를 진행하고, 공개하기 전에 확인을 받습니다. "업데이트해줘"라고 요청하면 최신 `main`을 받아 내 빌드만 갱신합니다([설치 · 업데이트](install-update.md)).

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `.github/workflows/release.yml`, `.github/workflows/web-version.yml`, `.github/workflows/server-release.yml`, `.github/scripts/check-release-tag.sh`, `.github/scripts/check-web-tag.sh`, `.github/scripts/check-server-tag.sh`, `.claude/skills/update-pinproof/SKILL.md`(B. 새 버전 내기) |
| 값의 정본 | 확장프로그램은 `apps/extension/package.json` 의 `version`(태그 · `package-lock.json` 과 같아야 함), 웹은 `apps/web/src/shared/config/versions.json`, 태그 검사 조건은 두 `check-*-tag.sh` |
| 검증 | 릴리스 워크플로의 태그 검사 · 타입 검사 · 단위 테스트 · 빌드, 공개된 zip 을 설치해 패널 맨 아래 버전 확인. 웹은 태그 워크플로 통과와 화면의 버전 표시 |

## 버전을 올리는 기준

셋 모두 같은 표를 쓰되, 그 대상에 닿은 변경만 셉니다. 확장프로그램만 바꿨으면 웹 버전은 그대로 두고, 웹 안에서도 소개 페이지와 PINProof Archive 는 따로 셉니다.

| 변경 | 올리는 자리 | 예 |
|---|---|---|
| 기능을 추가하거나 동작 · 화면 흐름을 바꿈 | 가운데 | `0.1.0` → `0.2.0` |
| 버그를 고치거나 문구 · 스타일을 다듬음 | 마지막 | `0.2.0` → `0.2.1` |
| 문서, 개발 설정, 다른 대상만 바꿈 | 올리지 않음 | |

`packages/shared`를 바꿨다면, 그 변경으로 동작이 달라지는 대상만 위 기준에 따라 올립니다.

처리 절차(`WORKFLOW_VERSION`)의 버전은 `apps/extension/lib/templates.ts`에서 따로 관리합니다.

## 언제 내는가

버전 번호는 그 버전을 받는 사람에게 하는 약속입니다. PR 이 몇 개 쌓였는지보다 "이 상태를 남에게 줘도 되는가"로 시점을 정합니다. 내가 쓰는 빌드는 [설치 · 업데이트](install-update.md)대로 커밋 단위로 갱신하므로 릴리스를 기다리지 않습니다.

| 상황 | 할 일 | 이유 |
| --- | --- | --- |
| `WORKFLOW_VERSION` 이 오르거나 `.pinproof/` 항목 형식이 바뀜 | 곧바로 확장프로그램 가운데 자리 | 같은 버전 번호인데 에이전트 절차 · 파일이 다르게 동작하면 안 됨 |
| 사용자가 체감하는 흐름 하나가 완성됨(이슈가 닫히고 하루 이상 써 봄) | 가운데 자리 | PR 마다가 아니라 주제 단위로 묶음 |
| 일상 사용을 막는 버그(담기 · 보내기 · 검수 · Archive 열람이 안 됨) | 바로 마지막 자리 | 다음 기능까지 기다리게 하지 않음 |
| 작은 버그 · 다듬기 | 다음 버전에 함께 | 버전이 너무 잦아지지 않게 |
| 체감되는 변경이 쌓였는데 한 달 넘게 새 버전이 없음 | 가운데 자리 | 배포본과 `main` 이 너무 벌어지지 않게 |

### 1.0.0 을 내는 시점

`0.x` 동안은 가운데 자리를 메이저처럼 씁니다. 1.0.0 은 그 대상의 마일스톤이 닫힐 때 냅니다([로드맵](../../AGENTS.md#로드맵)).

| 대상 | 1.0.0 |
| --- | --- |
| 확장프로그램 | 3단계(v2 형식)가 닫힐 때. 그 뒤로 항목 형식을 깨는 변경은 첫 자리를 올림 |
| 소개 페이지 | 웹 1 이 닫힐 때 |
| PINProof Archive | 웹 1 이 닫힐 때(프로젝트별로 찾아 관리하는 것이 완성 기준) |
| PINProof 서버 | 3단계가 닫힐 때(받는 형식이 굳음). 그 뒤로 받는 형식 · DB 를 깨는 변경은 첫 자리를 올림 |

## 웹 버전 올리기

1. 새 브랜치에서 `apps/web/src/shared/config/versions.json` 의 `onboarding` 이나 `archive` 를 바꿔 PR 을 올리고 `main`에 병합합니다. 웹 기능 PR 에 함께 넣어도 됩니다.
2. 최신 `main`을 받아 병합된 커밋에 태그를 올립니다.

   ```bash
   git switch main && git pull
   git tag archive-v0.2.0
   git push origin archive-v0.2.0
   ```

3. Actions 탭에서 "웹 버전 태그" 워크플로가 성공했는지 확인합니다. 실패하면 태그를 지우고(아래 "실패했을 때" 의 명령에서 태그 이름만 바꿈) 고친 커밋에 다시 올립니다.

## 확장프로그램 버전 올리기

아래 명령의 `0.2.0`을 새 버전으로 바꿔 실행합니다.

1. 새 브랜치에서 버전을 올립니다. `apps/extension/package.json`과 `package-lock.json`이 함께 바뀝니다.

   ```bash
   npm version 0.2.0 --workspace=@pinproof/extension --no-git-tag-version
   ```

2. 두 파일을 커밋해 PR을 올리고 `main`에 병합합니다.
3. 최신 `main`을 받아 병합된 커밋에 태그를 올립니다.

   ```bash
   git switch main && git pull
   git tag v0.2.0
   git push origin v0.2.0
   ```

4. 저장소의 Actions 탭에서 "릴리스" 워크플로가 성공했는지 확인합니다.
5. 공개된 zip을 [설치 · 업데이트](install-update.md#설치)대로 설치하고, 패널 맨 아래에 새 버전이 보이는지 확인합니다.

워크플로는 다음 중 하나라도 어긋나면 릴리스를 만들지 않고 실패합니다.

- 태그의 커밋이 `main`에 있습니다.
- 태그, `apps/extension/package.json`, `package-lock.json`의 버전이 같습니다.
- 타입 검사, 단위 테스트, 웹사이트와 확장프로그램의 빌드를 통과합니다.

## 서버 버전 올리기

서버는 `feature/server` 브랜치에서 관리하므로(`AGENTS.md` 의 "서버 작업 브랜치") 그 브랜치에 병합된 커밋에 태그를 올립니다. 아래 명령의 `0.1.0`을 새 버전으로 바꿔 실행합니다.

1. `feature/server` 에서 딴 브랜치에서 버전을 올립니다. `apps/server/package.json`과 `package-lock.json`이 함께 바뀝니다.

   ```bash
   npm version 0.1.0 --workspace=@pinproof/server --no-git-tag-version
   ```

2. 두 파일을 커밋해 `feature/server` 로 PR 을 올리고 병합합니다.
3. 최신 `feature/server` 를 받아 병합된 커밋에 태그를 올립니다.

   ```bash
   git switch feature/server && git pull
   git tag server-v0.1.0
   git push origin server-v0.1.0
   ```

4. Actions 탭에서 "서버 릴리스" 워크플로가 성공했는지 확인합니다. amd64 · arm64 이미지를 함께 만들어 30분 가까이 걸릴 수 있습니다.
5. 릴리스에 `compose.yaml`, `env.example`, `pinproof-server-<버전>-linux-amd64.tar.gz` · `-arm64.tar.gz` 가 붙었는지 보고, [설치](server.md#설치)대로 켜서 `/health` 의 `version` 이 새 버전인지 확인합니다.
6. 처음 낸 버전이면 GitHub 의 Packages 에서 `pinproof-server` 의 공개 범위를 정합니다. 비공개로 두면 레지스트리에서 받을 때 로그인이 필요합니다.

워크플로는 다음 중 하나라도 어긋나면 이미지를 올리지 않고 실패합니다.

- 태그의 커밋이 `feature/server` 나 `main`에 있습니다.
- 태그, `apps/server/package.json`, `package-lock.json`의 버전이 같습니다.
- 서버 단위 테스트를 러너와 이미지 안(amd64 · arm64)에서 모두 통과합니다.

레지스트리에 올린 뒤 공개 단계에서 실패하면, 같은 버전의 이미지는 다시 올라가 덮어써집니다. 릴리스를 공개한 뒤에는 이미지 태그도 바꾸지 않고 다음 버전을 냅니다.

## 실패했을 때

먼저 [릴리스 목록](https://github.com/haekii-studio/pinproof/releases)에서 그 버전이 공개됐는지 확인합니다.

| 상황 | 다시 시도하는 방법 |
|---|---|
| 공개 전, 네트워크 오류처럼 일시적인 실패 | 태그를 그대로 두고 Actions 탭에서 **Re-run failed jobs**를 누릅니다. 앞선 실행이 남긴 초안은 워크플로가 지우고 다시 만듭니다 |
| 공개 전, 코드나 설정을 고쳐야 하는 실패 | 태그를 지우고, 수정한 PR을 병합한 뒤 그 커밋에 같은 버전의 태그를 다시 올립니다 |
| 공개 전, 버전이나 커밋이 틀린 태그를 올림 | 태그를 지우고 올바른 태그를 올립니다. 틀린 태그를 남겨 두면 다음 릴리스의 변경 내용이 그 태그부터 계산될 수 있습니다 |
| 공개한 뒤에 문제를 발견 | 다음 버전을 냅니다. 릴리스를 지워도 같은 태그 이름은 다시 쓸 수 없습니다 |

올린 태그는 다음 명령으로 지웁니다.

```bash
git push origin --delete v0.2.0
git tag -d v0.2.0
```
