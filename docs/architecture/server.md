# PINProof 서버: 넘긴 항목의 원문과 검수 판정을 받아 쌓고 MCP 로 읽기

PINProof 서버는 쓰는 쪽이 사내망 · 폐쇄망 · 홈서버에 띄우는 서버입니다. 확장프로그램이 항목을 넘길 때(프롬프트 복사 · 보내기)와 검수할 때(승인 · 반려) 보낸 사건을 받아 SQLite 에 쌓고, AI 에이전트가 읽기 전용 MCP 로 그 원문을 조회합니다. 의존성 없는 Node 스크립트이고, Docker 이미지로 배포합니다. 설치 · 갱신 · 백업 · 옮기기는 [PINProof 서버 설치 · 갱신 · 백업](../guides/server.md)에 있습니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 실행 `apps/server/bin/pinproof-server.mjs` · HTTP `apps/server/src/server.mjs` · 필드 검사 `apps/server/src/fields.mjs` · DB `apps/server/src/db.mjs` · 설정과 토큰 `apps/server/src/config.mjs` · 요청 제한 `apps/server/src/rate-limit.mjs` · MCP `apps/server/src/mcp.mjs` · Archive 화면 `apps/server/src/archive.mjs` · `apps/web/src/shared/config/served-host.ts` · 이미지 `apps/server/Dockerfile` · `apps/server/compose.yaml` |
| 값의 정본 | 받는 필드 · 코드값 · 글자 수 상한 · 한 요청의 사건 수: `apps/server/src/fields.mjs`(무엇을 받을지는 [넘긴 항목의 원문 수집](../decisions/collection.md) 결정 1). 본문 상한 · 요청 제한 기본값: `apps/server/src/server.mjs` 의 `DEFAULT_LIMITS`. 환경 변수와 기본 포트 · 파일 이름: `apps/server/src/config.mjs`. 스키마: `apps/server/src/db.mjs` 의 `MIGRATIONS`. MCP 도구 · 지원 버전 · 한 번에 돌려주는 수: `apps/server/src/mcp.mjs` 의 `TOOLS` · `PROTOCOL_VERSIONS` · `MAX_LIMIT`, 세기 도구로 묶을 수 있는 열: `db.mjs` 의 `GROUP_COLUMNS` |
| 검증 | `apps/server/test/fields.test.mjs`(받는 필드 · 버리는 필드), `apps/server/test/db.test.mjs`(중복 · 지우기 · 스키마 버전), `apps/server/test/server.test.mjs`(토큰 · 요청 제한 · 응답 · Archive 화면), `apps/server/test/config.test.mjs`(토큰 파일 · 환경 변수), `apps/server/test/mcp.test.mjs`(도구 · 거르기 · HTTP), `apps/server/test/verdict.test.mjs`(검수 판정 · 되돌리기 · 옛 DB 올리기), `apps/server/test/fix.test.mjs`(고친 내용 남기기 · 판정에 잇기 · 중복). `npm test` 에 들어 있음 |

결정 이유와 고려했다가 뺀 방식은 [넘긴 항목의 원문 수집](../decisions/collection.md)에 있습니다.

## 실행

Node.js 22.13 이상이 필요합니다(`node:sqlite`). 저장소 루트에서 실행합니다. Docker 이미지 안에서는 같은 명령을 `docker compose exec server pinproof-server <명령>` 으로 씁니다.

```bash
npm run build:web                      # 서버 주소에서 열 PINProof Archive 를 만듦. 웹을 바꾸면 다시 실행
npm run server                         # 서버를 켬. 처음이면 토큰을 만들어 로그에 한 번 보여 줌
npm run server -- token                # 확장프로그램에 넣을 토큰을 다시 봄
npm run server -- token --rotate       # 토큰을 새로 만듦(켜 둔 서버는 다시 켜야 바뀜)
npm run server -- delete-install <id>  # 그 설치 id 로 받은 사건을 모두 지움
npm run server -- backup [파일]        # 켜 둔 채로 DB 를 한 파일로 떠 둠(기본은 데이터 폴더의 backups/)
npm run server -- restore <파일>       # 떠 둔 파일을 DB 로 되살림. 서버를 끈 뒤에 씀
```

Node 버전에 따라 `node:sqlite` 가 실험 기능이라는 경고가 한 번 나옵니다. 동작에는 영향이 없습니다.

설정은 환경 변수로 합니다. 이름과 기본값은 `apps/server/src/config.mjs` 의 `loadConfig` 에 있습니다.

| 변수 | 뜻 |
| --- | --- |
| `PINPROOF_DATA_DIR` | DB 와 토큰 파일을 두는 폴더. Docker 에서는 볼륨을 여기에 붙임 |
| `PINPROOF_HOST` · `PINPROOF_PORT` | 듣는 주소와 포트 |
| `PINPROOF_TOKEN` | 토큰을 직접 정할 때. 없으면 데이터 폴더의 `token` 파일을 쓰고, 그것도 없으면 만듦 |
| `PINPROOF_RETENTION_DAYS` | 받은 지 이 날수가 지난 사건을 켤 때와 하루마다 지움. 0 이면 지우지 않음 |
| `PINPROOF_RATE_PER_ADDRESS` · `PINPROOF_RATE_PER_INSTALL` | 1분 동안 주소 하나의 요청 수, 설치 id 하나의 사건 수. 0 이면 제한 없음 |
| `PINPROOF_WEB_ORIGINS` | 따로 띄운 PINProof Archive 의 출처. 서버가 여는 화면은 적지 않아도 됨(예: `https://archive.example`). 여럿이면 쉼표로 나눔. 비우면 이 컴퓨터에서 켠 Archive 만(`server.mjs` 의 `DEFAULT_WEB_ORIGINS`) |
| `PINPROOF_TRUST_PROXY` | `1` 이면 앞단 리버스 프록시가 붙인 `X-Forwarded-For` 의 첫 주소로 요청 제한을 셈 |

토큰은 원문과 함께 오가므로, 사내망이라도 https 를 붙인 리버스 프록시 뒤에 두기를 권합니다. 확장프로그램은 내 컴퓨터가 아닌 http 주소에 연결하면 경고를 보여 줍니다.

## API

`/health` 와 Archive 화면의 파일 말고는 모두 `Authorization: Bearer <토큰>` 이 필요합니다. 응답은 Archive 화면의 파일을 빼면 JSON 입니다.

| 경로 | 하는 일 | 응답 |
| --- | --- | --- |
| `GET /health` | 살아 있는지, 서버 버전과 스키마 버전 | `{ ok, version, schema }` |
| `POST /mcp` | 에이전트가 읽는 MCP(아래 "MCP") | JSON-RPC 응답 |
| `GET /archive` 와 화면 파일 | PINProof Archive(아래 "Archive 화면"). 토큰 없이 열리고 데이터는 들어 있지 않음. `/` 는 여기로 보냄 | HTML 등 |
| `GET /v1/events` | PINProof Archive 가 읽는 사건 한 쪽(새것부터). `query` · `category` · `limit`(상한은 `server.mjs` 의 `MAX_PAGE`) · `offset` 으로 거르고 나눔 | `{ total, offset, events, categories }` |
| `POST /v1/events` | 사건을 받아 쌓음. 본문은 `{ "events": [사건, …] }` | `{ accepted, duplicate, rejected: [{ index, id, reason }] }` |
| `DELETE /v1/installs/<설치 id>` | 그 설치 id 로 받은 사건과 그 항목을 고친 내용을 모두 지움 | `{ deleted }` |

넘김 사건 하나는 다음과 같습니다. 필드의 뜻은 결정 문서의 "보내는 것과 보내지 않는 것" 과 같고, 받는 값의 목록은 `fields.mjs` 가 정본입니다.

```json
{
  "id": "사건 id (uuid, 넘김마다 새로)",
  "type": "handoff",
  "uid": "항목 md 의 uid (예: mxvr6cns-b3lmlx)",
  "installId": "설치 id (uuid)",
  "at": "2026-12-20T10:42:00+09:00",
  "memo": "메모 원문",
  "expected": "기대: 의 원문",
  "kind": "element",
  "target": { "text": "담은 대상의 글자", "tag": "span" },
  "category": "카테고리 이름",
  "previousRejection": { "type": "unchanged", "memo": "반려 메모" },
  "env": "local",
  "via": "background",
  "agent": "claude"
}
```

검수 판정은 `type` 이 `verdict` 이고, 판정을 되돌리면 `verdict_undone` 을 보냅니다. `id` · `uid` · `installId` · `at` 은 넘김과 같고 나머지는 아래뿐입니다.

```json
{ "type": "verdict", "result": "rejected", "rejection": { "type": "unchanged", "memo": "반려 메모" }, "cause": "원인 요약 한 문장", "rules": [{ "name": "fit-width", "version": 2 }] }
{ "type": "verdict_undone", "verdictId": "되돌린 판정의 사건 id" }
```

- **필수**: `id` · `installId`(uuid), `uid`(항목 md 의 값, 예: `mxvr6cns-b3lmlx`), `type`, `at`(시간대가 붙은 ISO 8601), `kind`, `memo`. 나머지는 비워도 됩니다. 판정은 `kind` · `memo` 대신 `result`(반려면 `rejection.type` 도)가 필요하고, `cause` 와 `rules` 는 비워도 됩니다. `rules` 의 빈 배열은 쓴 규칙이 없다는 뜻이고, 없으면 기록이 없는 것입니다.
- **버리는 필드**: 위에 없는 필드(주소 · HTML · 소스 경로 · 프로젝트 경로 · 스크린샷 등)는 저장하지 않고 버립니다. 요청을 거절하지는 않습니다.
- **사건 하나가 틀리면**: 그 사건만 `rejected` 에 이유와 함께 돌려주고 나머지는 받습니다. 이유 코드는 `fields.mjs` 의 `normalizeEvent` 가 정합니다. 틀린 사건은 다시 보내도 같으므로 확장프로그램은 재시도하지 않습니다.
- **글자 수가 상한을 넘으면**: 잘라서 저장하지 않고 받지 않습니다. 원문이 아니게 되기 때문입니다.
- **중복**: 같은 사건 id 는 한 번만 남고 `duplicate` 로 셉니다. 확장프로그램은 응답을 못 받았으면 같은 사건을 그대로 다시 보내면 됩니다.
- **요청 전체를 거절하는 경우**: 토큰이 틀리면 401, 본문이 JSON 이 아니거나 `events` 배열이 없으면 400, 본문 · 사건 수가 상한을 넘으면 413, `Content-Type` 이 JSON 이 아니면 415, 요청 제한에 걸리면 429 와 `Retry-After`(초). 429 · 5xx 는 나중에 다시 보내면 받습니다.
- **CORS**: `chrome-extension://` 출처와 `PINPROOF_WEB_ORIGINS` 에 적은 웹 출처에만 엽니다. 웹 출처에는 읽기(GET)만 허용하고, 토큰은 똑같이 확인합니다. 확장프로그램 패널은 서버 주소의 사이트 권한 없이 이 CORS 로 보냅니다([PINProof 서버 연결](../features/server-connect.md)).

## Archive 화면

브라우저로 서버 주소(예: `http://localhost:8787`)를 열면 PINProof Archive 가 열립니다. 서버가 켜져 있는 동안 늘 열리므로 Archive 를 따로 켜지 않아도 됩니다. 처음 한 번 [서버 연결] 에 토큰만 넣으면 쌓인 넘김이 보이고, 화면이 보이는 동안 새로 온 사건을 스스로 다시 읽습니다. 보여 주는 규칙은 [PINProof Archive 의 로컬과 DB](../features/archive-server.md)와 같습니다.

- **파일**: `apps/web` 의 빌드 결과입니다. 이미지는 Dockerfile 이 만들어 넣고, 소스로 켤 때는 `npm run build:web` 을 먼저 실행합니다. 빌드하지 않았으면 화면 대신 그 방법을 알려 주고, 받기 · MCP 는 그대로 동작합니다.
- **자기 서버만 부름**: 화면에 표시(`SERVED_META`)를 넣어 준 서버에 바로 연결하고, CSP 로 다른 주소 호출과 다른 페이지에 끼워 넣기를 막습니다. 그래서 폐쇄망에서도 그대로 보입니다.
- **토큰**: 확장프로그램에 넣는 것과 같습니다. 그 브라우저의 `localStorage` 에 남아 다음부터는 바로 열리고, [연결 해제] 를 누르면 지워집니다. 여럿이 쓰는 컴퓨터에서는 다 본 뒤 연결을 해제합니다.
- **폴더 연결**: 브라우저는 `localhost` 나 https 주소에서만 폴더를 열어 줍니다. 다른 컴퓨터의 http 주소로 열면 DB 의 넘김만 보입니다.

## MCP

에이전트가 쌓인 원문을 직접 조회해 분류 · 패턴을 실험하고([결정 3](../decisions/collection.md)), 고친 내용을 남기는([결정 7](../decisions/collection.md)) 통로입니다. 쓰는 도구는 `record_fix` 하나이고 더하기만 합니다. 이미 있는 데이터를 바꾸거나 지우는 도구는 없습니다.

| 도구 | 하는 일 |
| --- | --- |
| `list_handoffs` | 넘김 사건의 원문과 그 넘김을 받아 고친 내용을 새것부터. 낱말(메모 · 기대 · 대상 글자 · 반려 메모 · 원인), 카테고리, 종류, 반려 유형(처음 · 다시 넘김), 검수 결과, 원인이 있는지, 적용한 규칙(이름 또는 버전까지), 환경, 넘긴 방법, 에이전트, 설치 id, 받은 기간으로 거르고 쪽을 나눔 |
| `get_item` | 항목 `uid` 하나의 사건을 시간 순서로. 반려 뒤 다시 넘긴 경우 메모와 반려 이유가 어떻게 바뀌었는지 봄. 되돌린 것까지 검수 판정 전부와 고친 내용 전부도 함께 |
| `count_handoffs` | 열 하나(카테고리 · 종류 · 반려 유형 · 검수 결과 · 적용한 규칙의 버전 · 날짜 등)로 묶어 사건 수와 서로 다른 항목 수를 많은 것부터 셈. 거르기 조건은 목록과 같음 |
| `record_fix` | 고친 직후 원인 · 수정 요약 · 바뀐 값의 전후 · 변경 규모 · 적용한 규칙을 남김. 항목이면 `uid`, 항목 없이 고쳤으면 무엇이 문제였는지를 함께. 같은 수정을 다시 부르면 앞의 것을 두고 `duplicate: true` |
| `list_fixes` | 남긴 수정을 새것부터. 낱말, 항목이 있는지, 검수 결과, 바뀐 속성, 적용한 규칙, 받은 기간으로 거름. 승인 · 반려 · 검수 전 · 항목 없음의 수도 함께 |

Claude Code 에서는 이렇게 연결합니다. `<서버 주소>` 와 `<토큰>` 은 확장프로그램에 넣는 것과 같습니다.

```bash
claude mcp add --scope user --transport http pinproof <서버 주소>/mcp --header "Authorization: Bearer <토큰>"
```

- **이름은 `pinproof` 로 둡니다.** [보내기] 로 실행한 에이전트는 승인을 물을 수 없어, 러너가 이 이름의 `record_fix` 만 미리 허용합니다(`apps/runner/src/runner.mjs` 의 `CLAUDE_ALLOW`). 다른 이름으로 연결하면 그때는 기록되지 않습니다.
- `--scope user` 는 내 모든 프로젝트에서 쓰게 합니다. 빼면 명령을 실행한 프로젝트에서만 연결됩니다.

- **전송**: MCP 의 Streamable HTTP 중 상태 없는 형태만 씁니다. `POST /mcp` 로 JSON-RPC 메시지 하나를 받아 JSON 하나로 답하고, 알림은 202 로 받습니다. SSE 스트림(`GET /mcp`) · 세션 id · 서버가 먼저 보내는 요청은 없습니다.
- **표준 SDK 를 쓰지 않은 이유**: 도구 몇 개를 부르는 데는 JSON-RPC 몇 가지(`initialize` · `tools/list` · `tools/call` · `ping`)면 되고, SDK 를 넣으면 서버의 무의존(폐쇄망 이미지에 패키지를 받지 않음)이 깨집니다. 리소스 · 프롬프트 · 스트리밍이 필요해지면 그때 SDK 로 옮깁니다.
- **보호**: 받는 API 와 같은 토큰과 요청 제한을 씁니다. 브라우저 페이지가 사내 주소의 MCP 를 부르지 못하게 `Origin` 이 붙은 요청은 403 으로 막습니다(MCP 의 DNS 리바인딩 권고). 도구 인자는 정해진 이름만 받고, 값은 SQL 자리표시자로만 넘깁니다.
- **틀린 인자**: 도구 결과의 `isError` 와 이유 문장으로 돌려줘 에이전트가 고쳐 다시 부르게 합니다. 모르는 도구 · 메서드는 JSON-RPC 오류입니다.

## DB

`PINPROOF_DATA_DIR` 의 SQLite 파일 하나입니다. 열 타입은 `TEXT` · `INTEGER` 만 쓰고 테이블은 `STRICT` 이며, 코드값은 `CHECK` 로 막습니다. 나중에 Postgres 로 옮길 수 있게 하는 타입 기준은 `todo/plan-db-ready-items.md` 를 따릅니다.

- `events`: 사건 한 줄. 사건 id 가 기본 키이고, `uid` 로 같은 항목의 사건(처음 넘김, 반려 뒤 다시 넘김)을 묶습니다. `occurred_at` 은 확장프로그램이 넘긴 시각, `received_at` 은 서버가 받은 시각(UTC)입니다.
- 스키마 버전은 `PRAGMA user_version` 에 두고, 켤 때 `MIGRATIONS` 를 차례로 적용합니다. DB 가 서버보다 새 스키마면 켜지 않습니다(이전 버전으로 되돌렸을 때 데이터를 망가뜨리지 않게).
- `verdicts`: 검수 판정 한 줄. 받을 때 같은 `uid` 의 앞선 넘김을 찾아 `handoff_id` 에 적고, 되돌리면 `undone_at` 을 적습니다. `cause` 는 에이전트가 적은 원인 요약입니다([결정 5](../decisions/collection.md)). `rules` 는 적용한 규칙의 이름과 버전을 담은 JSON 글자이고, 빈 배열은 쓴 규칙이 없음, `NULL` 은 기록 없음입니다([결정 6](../decisions/collection.md)). 넘김 하나에 판정이 여럿이면 되돌리지 않은 마지막 것을 결과로 봅니다.
- `fixes`: 에이전트가 남긴 수정 한 줄. `uid` 는 항목 없이 고쳤으면 `NULL` 이고, `fixed_minute` 은 처리한 시각을 분으로 내린 값으로 같은 항목의 중복을 막습니다. `changes` 와 `rules` 는 JSON 글자입니다. 넘김 · 판정과는 저장할 때가 아니라 읽을 때 시각으로 이으므로(`db.mjs` 의 `FIXES`) 늦게 도착한 판정도 맞는 수정에 붙습니다.

## 보안

| 위험 | 막는 방법 |
| --- | --- |
| 토큰 없이 보내거나 읽음 | `/health` 와 데이터가 없는 Archive 화면의 파일 말고는 모두 토큰 확인. 비교는 고정 시간(`timingSafeEqual`) |
| 토큰 맞히기 · 폭주 | 주소별 요청 수 제한(토큰이 틀린 요청도 셈), 설치 id 별 사건 수 제한 |
| 큰 본문으로 메모리 채우기 | 본문 상한을 넘으면 읽기를 멈추고 413 |
| 보내지 않기로 한 정보가 쌓임 | 정해진 필드만 골라 저장하고 나머지는 버림 |
| 토큰 파일 유출 | 데이터 폴더의 `token` 파일을 `0600` 으로 만듦 |

사용자 권한 관리(사람마다 다른 토큰)는 아직 없습니다. 토큰 하나를 팀이 함께 쓰고, 바꿀 때는 `token --rotate` 뒤 서버를 다시 켜고 확장프로그램에 새 토큰을 넣습니다.
