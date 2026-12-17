# 새 버전 내기

`v<버전>` 태그를 올리면 GitHub Actions(`.github/workflows/release.yml`)가 확장프로그램을 빌드하고, `pinproof-<버전>.zip`을 첨부한 [릴리스](https://github.com/haekii-studio/pinproof/releases)를 공개합니다. 공개한 릴리스의 태그와 첨부 파일은 바꿀 수 없습니다.

Claude Code에서는 "새 버전 내줘"라고 요청하면 `update-pinproof` 스킬이 아래 순서를 진행하고, 공개하기 전에 확인을 받습니다. "업데이트해줘"라고 요청하면 최신 `main`을 받아 내 빌드만 갱신합니다([설치 · 업데이트](install-update.md)).

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `.github/workflows/release.yml`, `.github/scripts/check-release-tag.sh`, `.claude/skills/update-pinproof/SKILL.md`(B. 새 버전 내기) |
| 값의 정본 | 버전은 `apps/extension/package.json` 의 `version`(태그 · `package-lock.json` 과 같아야 함), 태그 검사 조건은 `.github/scripts/check-release-tag.sh` |
| 검증 | 릴리스 워크플로의 태그 검사 · 타입 검사 · 단위 테스트 · 빌드, 공개된 zip 을 설치해 패널 맨 아래 버전 확인 |

## 버전을 올리는 기준

| 변경 | 올리는 자리 | 예 |
|---|---|---|
| 확장프로그램에 기능을 추가하거나 동작을 바꿈 | 가운데 | `0.1.0` → `0.2.0` |
| 확장프로그램의 버그를 고침 | 마지막 | `0.2.0` → `0.2.1` |
| 웹사이트, 문서, 개발 설정만 바꿈 | 올리지 않음 | |

`packages/shared`를 바꿨다면, 그 변경으로 확장프로그램의 동작이 달라질 때만 위 기준에 따라 올립니다.

처리 절차(`WORKFLOW_VERSION`)의 버전은 `apps/extension/lib/templates.ts`에서 따로 관리합니다.

## 순서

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
