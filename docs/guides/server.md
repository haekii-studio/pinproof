# PINProof 서버 설치 · 갱신 · 백업

PINProof 서버를 Docker 로 띄우고, 새 버전으로 바꾸고, 데이터를 떠 두거나 다른 장비로 옮기는 절차입니다. 서버가 무엇을 받고 어떻게 쌓는지는 [PINProof 서버](../architecture/server.md)에 있습니다.

| 방법 | 쓰는 경우 |
| --- | --- |
| 레지스트리에서 받기 | 서버 장비가 `ghcr.io` 에 닿을 때 |
| 이미지 파일로 설치 | 폐쇄망처럼 레지스트리에 닿지 않을 때. 릴리스에 붙은 `pinproof-server-<버전>-linux-<아키텍처>.tar.gz` 를 옮겨 읽어 들임 |
| 소스로 빌드 | 저장소를 받아 아직 릴리스하지 않은 커밋을 쓸 때 |

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/server/Dockerfile`(이미지), `apps/server/compose.yaml`(켜는 예시), `apps/server/.env.example`(설정 예시), `apps/server/bin/pinproof-server.mjs`(`token` · `backup` · `restore` 명령), `.github/workflows/server-release.yml`(레지스트리 · 이미지 파일) |
| 값의 정본 | 이미지 이름과 아키텍처는 `server-release.yml` 의 `IMAGE` · `PLATFORMS`, 컨테이너 안 경로 · 포트는 `Dockerfile` 의 `ENV`, 설정 변수는 `apps/server/src/config.mjs` |
| 검증 | PR 검사의 `server-image`(이미지 빌드와 이미지 안 단위 테스트), `apps/server/test/db.test.mjs`(backup · restore). 빈 환경에서 `docker compose up -d` → 확장프로그램 연결 → 넘기기 → MCP 조회는 손으로 확인 |

## 설치

Docker 와 Docker Compose(v2.24 이상)가 필요합니다. 서버 장비에 폴더를 하나 만들고 그 안에서 진행합니다.

1. 릴리스 목록에서 `server-v<버전>` 릴리스를 열고 `compose.yaml` 과 `env.example` 을 내려받습니다. 받은 `compose.yaml` 은 그 버전의 이미지를 켜도록 적혀 있습니다
2. `env.example` 을 `.env` 로 이름을 바꾸고 필요한 값만 고칩니다. 비워 두면 기본값을 씁니다
3. 폐쇄망이면 같은 릴리스의 이미지 파일을 서버 장비로 옮겨 읽어 들입니다. 장비가 Apple 실리콘 Mac · 라즈베리 파이면 `arm64`, 그 밖에는 대개 `amd64` 입니다

   ```bash
   docker load -i pinproof-server-0.1.0-linux-amd64.tar.gz
   ```

4. 서버를 켭니다. 레지스트리에 닿으면 이미지를 받아 오고, 3번에서 읽어 들였으면 그 이미지를 씁니다

   ```bash
   docker compose up -d
   ```

5. 확장프로그램에 넣을 토큰을 봅니다. 처음 켤 때 만들어 데이터 볼륨에 둡니다

   ```bash
   docker compose exec server pinproof-server token
   ```

6. 확장프로그램 패널 아래의 서버 버튼에서 서버 주소(`http://<서버 장비 주소>:8787`)와 토큰을 넣어 연결합니다. 주소가 내 컴퓨터가 아니고 https 가 아니면 경고가 나옵니다. 사내망이라도 https 를 붙인 리버스 프록시 뒤에 두기를 권합니다
7. 에이전트에 MCP 를 연결합니다. 명령은 [PINProof 서버](../architecture/server.md)의 "MCP" 에 있습니다. 연결하면 에이전트가 항목을 고칠 때마다 고친 내용을 서버에 남깁니다. 대화로 바로 시킨 수정까지 남기려면 [대화로 고친 것도 남기기](#대화로-고친-것도-남기기)를 따릅니다

쌓인 항목은 브라우저로 서버 주소(`http://<서버 장비 주소>:8787`)를 열고 토큰을 넣으면 PINProof Archive 에서 봅니다.

상태는 `docker compose ps` 의 `healthy`, 로그는 `docker compose logs server` 로 봅니다.

### 대화로 고친 것도 남기기

확장프로그램으로 담은 항목은 처리 절차가 기록을 시킵니다. 항목 없이 대화로 고친 화면은 에이전트가 읽는 지침에 아래 글을 넣어야 남습니다. 모든 프로젝트에서 남기려면 `~/.claude/CLAUDE.md`, 한 프로젝트에서만 남기려면 그 프로젝트의 `CLAUDE.md` 나 `AGENTS.md` 에 넣습니다.

```md
## 화면을 고친 뒤 기록

화면의 배치 · 간격 · 크기 · 색 · 글자 · 상태 표시를 고쳤으면, 답하기 전에 pinproof MCP 의 `record_fix` 를 문제마다 한 번 부른다.

- PINProof 항목(`.pinproof/`)을 처리한 것이면 그 처리 절차를 따르고, 여기서 다시 부르지 않는다.
- `problem` 에 무엇이 문제였는지, `cause` 에 원인, `summary` 에 어떻게 고쳤는지를 한 문장씩 쓴다. 값이 바뀌었으면 `changes` 에 전후를 넣는다.
- 코드, 파일 · 폴더 · 브랜치 · 컴포넌트 이름, 주소, 회사 · 고객 이름은 쓰지 않는다.
- 새 화면을 처음 만드는 중이거나 도구가 없으면 부르지 않는다. 실패하면 되풀이하지 말고 답에 한 줄로 알린다.
```

지침은 에이전트가 빠뜨릴 수 있고, 이렇게 고친 것은 나중에 채울 길이 없습니다. 남은 것은 에이전트에게 "pinproof MCP 의 `list_fixes` 로 최근 수정을 보여줘" 라고 물어 확인합니다.

### 레지스트리 이미지를 받지 못할 때

처음 올린 GHCR 패키지는 비공개일 수 있습니다. 저장소 관리자가 GitHub 의 Packages 에서 `pinproof-server` 의 공개 범위를 바꾸거나, 위의 이미지 파일로 설치합니다.

### 소스로 빌드

저장소 루트에서 이미지를 만들고, `.env` 의 `PINPROOF_SERVER_VERSION` 을 만든 태그(아래에서는 `dev`)로 적은 뒤 4번부터 진행합니다.

```bash
docker build -f apps/server/Dockerfile -t ghcr.io/haekii-studio/pinproof-server:dev .
```

## 갱신

1. [백업](#백업)으로 DB 를 떠 둡니다
2. `.env` 의 `PINPROOF_SERVER_VERSION` 을 새 버전으로 바꿉니다. 폐쇄망이면 새 이미지 파일을 먼저 `docker load` 로 읽어 들입니다
3. 새 이미지로 다시 켭니다. 데이터 볼륨은 그대로 남고, 서버가 켜질 때 DB 스키마를 새 버전으로 올립니다

   ```bash
   docker compose pull   # 레지스트리에 닿을 때만
   docker compose up -d
   ```

새 버전의 서버가 올린 DB 는 옛 버전 서버가 열지 않습니다. 되돌리려면 1번에서 떠 둔 파일을 [되살리기](#되살리기)로 되살린 뒤 옛 버전으로 켭니다.

## 백업

서버를 켜 둔 채로 DB 를 한 파일로 떠 두고, 그 파일을 서버 장비로 꺼냅니다. 파일 이름은 `backup` 명령이 출력합니다.

```bash
docker compose exec server pinproof-server backup
docker compose cp server:/data/backups/pinproof-20261220-120345.db ./
```

떠 둔 파일은 데이터 볼륨의 `backups/` 에도 남습니다. 볼륨을 통째로 지우는 `docker compose down -v` 는 이 파일까지 지우므로, 꺼낸 파일을 다른 곳에 보관합니다. 토큰은 백업에 들어가지 않습니다.

## 되살리기

떠 둔 파일이 있는 폴더에서 서버를 끄고 되살린 뒤 다시 켭니다. 지금 DB 는 지우기 전에 볼륨의 `backups/before-restore-<시각>.db` 로 떠 둡니다.

```bash
docker compose stop
docker compose run --rm -v "$PWD:/import:ro" server restore /import/pinproof-20261220-120345.db
docker compose up -d
```

## 다른 장비로 옮기기

1. 옛 장비에서 [백업](#백업)으로 파일을 꺼냅니다
2. 새 장비에 [설치](#설치)의 1~4번을 하고, 같은 폴더에 1번의 파일을 둡니다
3. 새 장비에서 [되살리기](#되살리기)를 합니다
4. 확장프로그램에서 [연결 끊기] 를 누르고 새 장비의 주소와 토큰(설치 5번)으로 다시 연결합니다. 에이전트의 MCP 설정도 새 주소로 바꿉니다. 옛 토큰을 계속 쓰려면 `.env` 의 `PINPROOF_TOKEN` 에 옛 토큰을 적고 켭니다

연결을 끊으면 아직 보내지 못한 사건은 지워집니다. 4번 전에 서버 버튼의 대기열이 비었는지 확인하고, 남아 있으면 옛 서버가 켜져 있는 동안 [다시 보내기] 를 누릅니다.
