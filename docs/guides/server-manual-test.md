# PINProof 서버 직접 확인하기

PINProof 서버, Docker 이미지, 확장프로그램의 서버 연결을 사람이 직접 처음부터 끝까지 확인하는 순서입니다. 한 번 따라 하면 2단계의 끝나는 조건(빈 환경에서 Docker 로 서버를 띄우기 → 확장프로그램에서 연결 → 넘기기 → MCP 로 조회)을 모두 보게 됩니다. Apple 실리콘 Mac 과 Chrome 을 기준으로 적었습니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/server`(서버 · `Dockerfile` · `compose.yaml`), `apps/extension/lib/collect.ts`(보내기), `apps/extension/entrypoints/sidepanel/App.tsx` 의 `ServerConnect`(서버 버튼) |
| 값의 정본 | 설치 절차는 [PINProof 서버 설치 · 갱신 · 백업](server.md), 서버 동작은 [PINProof 서버](../architecture/server.md), 화면의 기대 동작은 [PINProof 서버 연결](../features/server-connect.md) |
| 검증 | 이 문서 자체가 사람이 하는 확인 절차. 같은 흐름을 자동으로 보는 것은 `.claude/skills/verify-pinproof/scripts/journeys/server-connect.mjs` |

전체 시간은 1시간 안쪽입니다. 단계마다 **기대 결과** 와 다르면 [기록할 것](#문제가-생기면-기록할-것)에 적어 둡니다.

## 0. 준비물

| 준비물 | 확인 명령 | 없으면 |
| --- | --- | --- |
| Docker Desktop(실행 중) | `docker version` 에 Server 가 보임, `docker compose version` 이 2.24 이상 | Docker Desktop 을 설치하고 켬 |
| Node.js 22.13 이상 | `node -v` | 확장프로그램 빌드에 필요 |
| git | `git --version` | |
| Chrome | | |
| Claude Code (6번에서만) | `claude --version` | 6번은 `curl` 로 대신할 수 있음 |

서버 코드는 `main` 이 아니라 `feature/server` 브랜치에만 있습니다. 평소 쓰는 저장소 폴더의 브랜치를 바꾸지 않도록, 옆에 따로 작업 폴더(워크트리)를 만들어 씁니다.

## 1. feature/server 를 받아 빌드하기

평소 쓰는 pinproof 저장소 폴더에서 실행합니다.

```bash
git fetch origin feature/server
```

```bash
git worktree add ../pinproof-server origin/feature/server
```

```bash
cd ../pinproof-server && npm ci && npm run build:ext
```

**기대 결과**: `apps/extension/.output/chrome-mv3/manifest.json` 이 생깁니다.

## 2. 확장프로그램을 서버 연결이 들어간 빌드로 바꾸기

평소 빌드와 같은 확장 ID 라서, 같은 카드의 폴더만 바꿉니다. 카드를 제거하면 저장된 데이터가 지워질 수 있으니 제거하지 않습니다.

1. `chrome://extensions` 에서 **압축해제된 확장 프로그램 로드** 를 누르고 `../pinproof-server/apps/extension/.output/chrome-mv3` 를 고릅니다
2. PINProof 카드의 경로가 `pinproof-server` 폴더로 바뀌었는지 봅니다
3. 시험용 화면을 엽니다. 평소 개발 중인 프로젝트의 `localhost` 화면을 써도 되고, 없으면 `pinproof-server` 폴더에서 아래 명령으로 웹사이트 개발 서버를 켜고 `http://localhost:5173` 을 엽니다

   ```bash
   npm run dev:web
   ```

4. 사이드 패널을 열어 평소처럼 폴더를 연결합니다. 실제 프로젝트의 `.pinproof/` 를 어지럽히고 싶지 않으면 빈 폴더를 하나 만들어 연결합니다

**기대 결과**: 패널 아래 오른쪽에 서버 버튼이 보이고, 아직 연결하지 않은 상태로 표시됩니다(기본은 미연결).

시험이 끝나고 평소 빌드로 돌아가는 방법은 [9. 정리](#9-정리)에 있습니다.

## 3. Docker 로 서버 띄우기

아직 `server-v*` 릴리스를 낸 적이 없어 레지스트리에 이미지가 없습니다. 이미지를 직접 만듭니다. `pinproof-server` 폴더에서 실행합니다(처음에는 Node 이미지를 받느라 몇 분 걸립니다).

```bash
docker build -f apps/server/Dockerfile -t ghcr.io/haekii-studio/pinproof-server:dev .
```

빈 환경을 흉내 내려고 저장소 밖에 새 폴더를 만들고, 켜는 데 필요한 파일 두 개만 복사합니다.

```bash
mkdir -p ~/pinproof-server-test && cp apps/server/compose.yaml ~/pinproof-server-test/ && cp apps/server/.env.example ~/pinproof-server-test/.env
```

`~/pinproof-server-test/.env` 를 열어 `PINPROOF_SERVER_VERSION=` 줄을 `PINPROOF_SERVER_VERSION=dev` 로 바꿉니다. 이후 명령은 모두 이 폴더에서 실행합니다.

```bash
cd ~/pinproof-server-test && docker compose up -d
```

```bash
docker compose logs server
```

```bash
curl http://localhost:8787/health
```

30초쯤 기다린 뒤 상태를 봅니다.

```bash
docker compose ps
```

**기대 결과**
- 로그에 `PINProof 서버 0.1.0 · … · 사건 0건` 과 `토큰을 새로 만들었습니다. 확장프로그램에 넣을 토큰: …` 이 보입니다
- `/health` 가 `{"ok":true,"version":"0.1.0","schema":1}` 를 돌려줍니다
- `docker compose ps` 의 STATUS 가 `(healthy)` 입니다

토큰은 언제든 다시 볼 수 있습니다.

```bash
docker compose exec server pinproof-server token
```

## 4. 확장프로그램에서 연결하기

1. 패널 아래의 서버 버튼을 누릅니다
2. **보내는 내용** 을 펼쳐 미리보기를 봅니다
   - **기대 결과**: 메모, 기대, 담은 대상의 글자 같은 값만 있고 주소 · 선택자 · 소스 위치는 없습니다
3. 서버 주소에 `http://localhost:8787`, 토큰에 아무 글자나 넣고 **연결** 을 누릅니다
   - **기대 결과**: 토큰이 맞지 않는다는 알림이 나오고 연결되지 않습니다
4. 토큰을 3번의 진짜 토큰으로 바꾸고 **연결** 을 누릅니다
   - **기대 결과**: 연결된 주소가 보이고, **넘길 때 보내기** 가 켜져 있으며, 서버 버튼이 연결 상태로 바뀝니다

## 5. 넘기면 서버에 쌓이는지 보기

1. 화면에서 요소 하나를 담고 메모를 씁니다. 메모 안에 `기대:` 로 시작하는 문단을 하나 넣습니다. 예:

   ```
   버튼 글자가 잘림
   기대: 글자가 버튼 안에 다 보임
   ```

2. 그 카테고리의 **프롬프트 복사** 를 누릅니다
3. 서버에 들어왔는지 봅니다. `<토큰>` 을 진짜 토큰으로 바꿉니다

   ```bash
   curl -s http://localhost:8787/mcp -H "Authorization: Bearer <토큰>" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_handoffs","arguments":{}}}'
   ```

**기대 결과**
- 응답의 `total` 이 1 이고, `memo` 에 쓴 메모 전체, `expected` 에 `기대:` 문단, `via` 에 `copy`, `category` 에 고른 카테고리 이름이 그대로 있습니다
- 응답 어디에도 화면 주소, 선택자, 소스 경로가 없습니다
- `uid` 가 연결한 폴더의 `.pinproof/items/001.md` 맨 위 `uid` 와 같습니다
- 러너를 등록해 두었다면 **보내기** 로도 넘겨 봅니다. 사건이 하나 더 생기고 `via` 가 `background` 나 `terminal` 같은 보낸 방법으로 들어갑니다

## 6. 에이전트에서 MCP 로 읽기

Claude Code 에 서버를 MCP 로 등록합니다.

```bash
claude mcp add --transport http pinproof http://localhost:8787/mcp --header "Authorization: Bearer <토큰>"
```

`claude` 를 켜고 이렇게 물어봅니다.

- "pinproof MCP 로 쌓인 넘김 목록 보여줘" → `list_handoffs`
- "그 항목 uid 로 자세히 보여줘" → `get_item`
- "카테고리별로 몇 건인지 세어줘" → `count_handoffs`

**기대 결과**: 세 도구가 모두 불리고, 5번에서 넘긴 메모 원문을 그대로 읽어 답합니다. 쓰기 도구는 없습니다.

시험이 끝나면 등록을 지웁니다.

```bash
claude mcp remove pinproof
```

## 7. 서버가 꺼졌을 때와 다시 켰을 때

```bash
docker compose stop
```

1. 다른 항목을 하나 더 담고 **프롬프트 복사** 를 누릅니다
   - **기대 결과**: 복사는 평소처럼 됩니다. 서버 버튼이 경고 상태가 되고, 보내지 못한 수(1)가 표시됩니다

```bash
docker compose start
```

2. 서버 버튼을 열어 **다시 보내기** 를 누릅니다
   - **기대 결과**: 보내지 못한 수가 없어지고, 5번의 `curl` 에서 `total` 이 하나 늘어납니다
3. 데이터가 남는지 봅니다. 컨테이너를 지웠다가 다시 만듭니다(데이터 볼륨은 남김)

   ```bash
   docker compose down && docker compose up -d
   ```

   - **기대 결과**: 로그의 `사건 N건` 이 지우기 전과 같고, 토큰도 그대로라 확장프로그램을 다시 연결하지 않아도 됩니다

## 8. 끄기 · 연결 끊기 · 백업 · 되살리기

1. 서버 버튼에서 **넘길 때 보내기** 를 끄고 항목을 넘깁니다
   - **기대 결과**: 서버의 `total` 이 늘지 않고, 보내지 못한 수로도 쌓이지 않습니다
2. 켜 둔 채로 백업하고, 파일을 이 폴더로 꺼냅니다. 파일 이름은 첫 명령이 출력합니다

   ```bash
   docker compose exec server pinproof-server backup
   ```

   ```bash
   docker compose cp server:/data/backups/<출력된 파일 이름> ./backup.db
   ```

3. 데이터 볼륨까지 지워 새 장비를 흉내 낸 뒤 되살립니다

   ```bash
   docker compose down -v
   ```

   ```bash
   docker compose run --rm -v "$PWD:/import:ro" server restore /import/backup.db
   ```

   ```bash
   docker compose up -d && docker compose logs server
   ```

   - **기대 결과**: `사건 N건을 되살렸습니다` 가 나오고 로그의 사건 수가 같습니다. 볼륨을 지웠으므로 토큰은 새로 만들어집니다. 그래서 4번처럼 확장프로그램을 새 토큰으로 다시 연결해야 합니다
4. 서버 버튼에서 **연결 끊기** 를 누릅니다
   - **기대 결과**: 미연결 상태로 돌아갑니다. 보내지 못한 사건이 남아 있었다면 지울지 먼저 묻습니다

### 폐쇄망 설치 흉내 (선택)

레지스트리 없이 이미지 파일로 옮겨 켜는 길입니다.

```bash
docker save ghcr.io/haekii-studio/pinproof-server:dev | gzip > pinproof-server-dev.tar.gz
```

```bash
docker compose down && docker rmi ghcr.io/haekii-studio/pinproof-server:dev
```

```bash
docker load -i pinproof-server-dev.tar.gz && docker compose up -d --pull never
```

**기대 결과**: `docker load` 가 이미지를 읽어 들이고, 서버가 다시 `healthy` 가 됩니다.

### 다른 컴퓨터에서 연결 (선택)

같은 네트워크의 다른 컴퓨터 Chrome 에서 서버 주소를 `http://<서버 Mac 의 IP>:8787` 로 넣어 연결해 봅니다.

**기대 결과**: 내 컴퓨터가 아닌 http 주소라서 경고가 보이지만 연결과 보내기는 됩니다. 연결되지 않으면 Mac 의 방화벽이 8787 포트를 막고 있는지 봅니다.

## 9. 정리

서버와 데이터를 모두 지웁니다.

```bash
cd ~/pinproof-server-test && docker compose down -v && docker rmi ghcr.io/haekii-studio/pinproof-server:dev
```

평소 빌드로 돌아갑니다. `chrome://extensions` 에서 **압축해제된 확장 프로그램 로드** 로 평소 저장소의 `apps/extension/.output/chrome-mv3` 를 다시 고릅니다. 평소 빌드에는 서버 버튼이 없습니다.

시험용 작업 폴더를 지웁니다. 평소 저장소 폴더에서 실행합니다.

```bash
git worktree remove ../pinproof-server
```

## 문제가 생기면 기록할 것

| 항목 | 예 |
| --- | --- |
| 단계 번호와 한 일 | 7-2, 다시 보내기를 누름 |
| 기대 결과와 실제 결과 | 보내지 못한 수가 그대로 1 |
| 서버 로그 | `docker compose logs server` 의 마지막 몇 줄 |
| 화면 | 서버 버튼 창의 스크린샷 |
| 환경 | macOS 와 Chrome 버전, `docker version` 의 Server 버전 |

이 표를 그대로 전해 주면 원인을 찾기 쉽습니다.
