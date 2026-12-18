# 러너: 패널의 [보내기] 가 에이전트 실행이 되기까지

패널의 [보내기] 는 `.pinproof/requests/` 에 요청 파일을 쓰는 것뿐입니다. 사용자 컴퓨터에서 도는 러너가 그 파일을 읽어, 설정에서 고른 에이전트(기본 Claude Code)를 헤드리스로 실행합니다. 확장프로그램은 내 컴퓨터의 프로그램을 직접 실행할 수 없어서, 러너를 켜고 폴더를 연결하는 일만 Chrome Native Messaging 으로 부탁합니다. 화면에서는 "에이전트 연결" 이라고 부릅니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 패널 `apps/extension/entrypoints/sidepanel/usePinProof.ts`(러너 확인 · 연결 · 보내기), `apps/extension/lib/runnerHost.ts`, `apps/extension/lib/fs.ts`(러너 절) · Chrome 호스트 `apps/runner/bin/pinproof-native-host.mjs`, `apps/runner/src/native.mjs` · 러너 `apps/runner/bin/pinproof-runner.mjs`, `apps/runner/src/runner.mjs` · 설치 `.claude/skills/update-pinproof/scripts/update-local.mjs` |
| 값의 정본 | 파일 이름 · 형식 버전 · 주기 · 이름: `apps/runner/src/protocol.mjs` 와 `packages/shared/src/runner.ts`(둘이 같은지 테스트가 확인). 러너의 확인 주기 `POLL_MS` 는 `apps/runner/bin/pinproof-runner.mjs`, 폴더 찾기의 깊이 · 시간 제한 · 건너뛰는 폴더는 `apps/runner/src/native.mjs` 의 `findProject`, 패널의 다시 읽기 주기는 `usePinProof.ts` 의 주기 갱신 `setInterval` |
| 검증 | `apps/runner/test/runner.test.mjs`(요청 처리), `apps/runner/test/native.test.mjs`(메시지 틀 · 폴더 찾기 · 연결 · 설치), `apps/runner/test/servers.test.mjs`(워크트리별 개발 서버), `apps/extension/tests/runnerProtocol.test.ts`(양쪽 약속 · 확장 ID) · 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/agent-link.mjs` · 기능 [에이전트 연결과 보내기](../features/agent-link.md) |

결정 이유와 고려했다가 뺀 방식은 [러너 방식으로 전달](../decisions/runner.md)에 있습니다.

## 세 주체

| 주체 | 하는 일 | 켜지는 때 | 꺼지는 때 |
| --- | --- | --- | --- |
| 패널(사이드 패널) | 요청 파일을 쓰고, 상태 파일과 요청 파일을 주기적으로 읽어 버튼과 알림을 바꿈. 러너에게 hello · link 를 보냄 | 사용자가 패널을 열 때 | 패널을 닫을 때. 러너와 진행 중인 처리에는 영향 없음 |
| Chrome 호스트 | 패널의 메시지 하나를 받아 답함. 러너를 켜거나 폴더를 찾아 연결함 | 패널이 `chrome.runtime.sendNativeMessage` 를 부를 때마다 Chrome 이 새로 켬 | 답을 보내면 바로 끝남 |
| 러너 프로세스(`start`) | 연결한 프로젝트들의 요청을 확인해 에이전트를 실행하고, 상태 파일을 고침 | 호스트가 Chrome 과 떨어진 프로세스로 켬(연결한 프로젝트가 있고 꺼져 있을 때). 직접 `npm run runner -- start` 로도 켤 수 있음 | 로그아웃 · 재부팅, `install-host` · `uninstall-host`, `SIGTERM` · `Ctrl+C`. 꺼지면 다음에 패널이 열릴 때 다시 켜짐 |

러너는 한 컴퓨터에 하나만 돕니다(`~/.pinproof/runner.lock` 의 pid). 둘째로 켜진 러너는 이를 보고 바로 끝납니다.

## 파일

| 위치 | 쓰는 쪽 | 내용 |
| --- | --- | --- |
| `.pinproof/requests/<id>.json` | 패널이 만들고 러너가 상태를 고침 | 처리할 항목 파일 이름, 카테고리, 상태와 시각, 에이전트, 세션, 로그 위치, 오류, 끝난 뒤의 완료 · 미완료 항목, 에이전트의 마지막 출력, 이어 열기 명령 |
| `.pinproof/runner/status.json` | 러너 | 연결 표시: 형식 버전, 러너 버전, 에이전트, pid, 고친 시각, 처리 중인 요청 |
| `.pinproof/runner/session.json` | 러너 | 다음 요청이 이어 갈 에이전트 세션 |
| `.pinproof/runner/logs/<id>.log` | 러너(에이전트 출력) | 요청마다의 실행 로그. Claude Code 는 stream-json(한 줄에 이벤트 하나)이라 처리 중에도 진행을 읽을 수 있음 |
| `.pinproof/runner/project-id` | 패널 | 이 프로젝트의 무작위 표시. 러너가 디스크에서 폴더를 찾을 때 씀 |
| `~/.pinproof/runner.json` | `link` · `agent` 명령, 호스트의 link | 연결한 프로젝트 목록, 고른 에이전트, 에이전트별 실행 명령(`start` · `resume` · `open`). 기본 에이전트는 읽을 때 저장된 명령 위에 새로 생긴 기본 명령을 더함 |
| `~/.pinproof/runner.lock` · `runner.log` | 러너 | 실행 중인 러너의 pid, 러너 출력 |
| `~/.pinproof/terminal/<요청 id>.command` | 호스트의 open | 터미널 새 창이 실행하는 스크립트: 지금 `node` 와 `PATH` 로 `watch <폴더> <요청 id>` 를 켬 |
| `~/.pinproof/native-host.sh` | `install-host` | Chrome 이 켜는 실행 파일. 설치할 때의 `node` 경로와 `PATH` 를 적어 둠 |
| `<Chrome 사용자 폴더>/NativeMessagingHosts/dev.pinproof.runner.json` | `install-host` | Chrome 등록: 실행 파일 경로와 부를 수 있는 확장 ID |

`.pinproof/` 는 `.git/info/exclude` 로 Git 에서 빠져 있습니다([저장 구조](storage.md)).

## 요청 상태

```
[패널]  보내기(백그라운드) → requests/<id>.json  state: queued
        보내기(터미널 · Claude 앱) → 호스트 launch 뒤 state: launched 기록. 러너는 처리하지 않음
[러너]  확인 주기마다 프로젝트별로 가장 오래된 queued 하나를 맡음 → state: running (runnerPid, sessionId, startedAt, 에이전트를 켠 뒤 agentPid)
[watch]  처리 중 Ctrl+C → 요청에 handoffAt 을 쓰고 agentPid 에 SIGTERM → 러너가 끝을 받아 실패 대신 incomplete(handedOff)로 씀
[러너]  에이전트가 끝나면 항목 md 의 status 를 읽어 completed · incomplete 를 나눔
        종료 코드 0, 모두 완료        → state: done, session.json 갱신
        종료 코드 0, 완료 안 된 항목 있음 → state: incomplete, session.json 갱신(다음 요청이 같은 세션을 이어 감)
        그 밖(실행 오류 · 0 이 아닌 종료 코드) → state: failed (error, exitCode). 이어 가던 세션이면 session.json 을 지워 다음은 새 세션
        어느 상태든 로그 끝부분(message)과 이어 열기 명령(resumeCommand, 에이전트에 open 이 있을 때)을 함께 씀
[패널]  주기 갱신에서 상태가 바뀐 요청을 한 번 알림(처리를 마쳤습니다 · 미완료로 끝났습니다 · 실패했습니다)
```

- 종료 코드 0 은 "에이전트가 끝났다" 는 뜻일 뿐, 항목이 완료됐다는 뜻이 아닙니다. 헤드리스 실행에서 승인이 필요한 명령이 거부되거나 에이전트가 질문을 남기면, 정상으로 끝나도 항목은 `대기` 로 남습니다. 그래서 완료 여부는 항목 파일로 따로 확인해 `done` 과 `incomplete` 를 나눕니다(#58). `incomplete` 는 실행 오류인 `failed` 와 달리 이어서 처리하면 되는 상태입니다.
- 패널은 항목이 든 가장 최근 요청이 `incomplete` · `failed` 이고 그 항목이 완료되지 않았으면, 항목에 미완료(테두리) · 실패(칠함) 표시를 붙이고 펼친 내용에 오류 · `message` 와 [터미널에서 이어 열기](`resumeCommand` 복사)를 보여 줍니다(`stoppedRequestFor`).
- `incomplete` 상태를 더하면서 형식 버전(`RUNNER_PROTOCOL`)을 올렸습니다. 확장프로그램과 러너를 함께 갱신해야 [보내기] 가 보입니다.

- 프로젝트마다 한 번에 하나씩, 만든 순서대로 처리합니다. 서로 다른 프로젝트는 동시에 처리합니다.
- 처리 중에 더 보낸 요청은 줄을 섰다가, 앞 요청을 처리한 세션을 이어서 실행합니다(`resume` 명령이 있는 에이전트).
- 러너가 처리 도중 꺼지면 그 요청은 `running` 으로 남습니다. 다음에 켜진 러너가 이를 `failed`("러너가 처리 도중 꺼졌습니다")로 바꾸고 다시 실행하지 않습니다.
- 패널은 상태 파일의 형식 버전이 같고 고친 시각이 최근일 때만(`RUNNER_STALE_MS`) 러너가 켜져 있다고 봅니다. 그때 카테고리 머리에 복사 · 보내기 아이콘 버튼이 보이고, 아니면 [프롬프트 복사] 하나로 돌아갑니다.

## 보내는 곳

패널 오른쪽 아래(버전 줄 끝)의 **보내는 곳** 으로 [보내기] 의 대상을 고릅니다. 고른 값은 이 브라우저에 기억합니다(`chrome.storage.local`).

| 보내는 곳 | [보내기] 가 하는 일 | 필요한 것 | 패널이 아는 것 |
| --- | --- | --- | --- |
| 백그라운드 | `.pinproof/requests/` 에 `queued` 요청을 쓰고 러너가 헤드리스로 처리 | 러너 연결 표시가 최근 | 처리 중 · 진행 · 완료 · 미완료 · 실패 |
| 터미널 | 호스트 `launch` 가 터미널 새 창에서 대화형 에이전트(`interactive`, 기본 `claude "<프롬프트>"`)를 켬 | 호스트 등록과 이 폴더의 연결 | 항목 파일의 완료만 |
| Claude 앱 | 호스트 `launch` 가 `claude://code/new?folder=<폴더>&q=<프롬프트>` 를 열어 Claude 앱(Desktop)에 새 Code 세션을 엶 | 위와 같음. Claude 앱은 macOS 와 구독 로그인이 필요 | 항목 파일의 완료만 |

- 프롬프트는 셋 다 같습니다. 호스트가 항목 파일 이름과 카테고리를 러너의 요청과 같은 규칙(`checkRequest`)으로 확인하고 [프롬프트 복사] 와 같은 문구(`promptFor`)를 직접 만듭니다.
- 터미널 · Claude 앱으로 보내면 패널은 `launched` 요청 파일을 기록으로 남깁니다. 러너는 이 상태를 처리하지 않고, 패널은 이 기록으로 앞서 미완료 · 실패한 표시를 지웁니다.
- Claude 앱 링크는 프롬프트를 입력창에 채우는 데까지입니다. 처음 그 폴더를 열 때의 확인과 전송은 Claude 앱에서 합니다.
- 미완료 · 실패 항목의 [Claude 앱에서 이어 열기] 는 호스트 `open { app: 'desktop' }` 으로 요청의 세션을 `claude --desktop --resume <세션>`(`desktop` 명령)으로 엽니다. 처리 중인 세션은 Claude 앱으로 옮길 수 없어 거절합니다.

## 진행 보기와 터미널

처리 중인 보내기 버튼은 스피너가 돌고, 누르면 그 자리에 진행이 펼쳐집니다. 패널은 요청의 `log` 를 2초마다 다시 읽어 `progressLines`(`packages/shared/src/agentLog.mjs`)로 최근 줄을 보여 줍니다(시작, 에이전트의 말, 도구 호출, 도구 오류 · 거부, 끝). 이 해석은 러너의 `watch` 와 같은 코드입니다.

[터미널에서 열기] 는 호스트에 `open { projectId, requestId }` 를 보냅니다.

1. 호스트는 연결한 프로젝트에서 요청 파일을 찾고, `~/.pinproof/terminal/<요청 id>.command` 를 써서 터미널 새 창으로 엽니다(macOS 는 Terminal, Linux 는 `x-terminal-emulator` 등 찾은 터미널).
2. 창에서는 `watch` 가 로그를 따라가며 같은 진행 줄을 씁니다.
3. 처리 중에 Ctrl+C 를 누르면 `watch` 가 요청에 `handoffAt` 을 쓰고 에이전트(`agentPid`)를 멈춥니다. 러너는 이를 실패가 아니라 미완료(`handedOff`)로 끝내고, `watch` 는 같은 세션을 대화형 명령(`open`, 기본 `claude --resume <세션>`)으로 엽니다. 사용자는 그 창에서 Claude 에게 바로 지시하고 승인합니다.
4. 이미 끝난 요청이면 진행을 끝까지 보여 준 뒤 Enter 로 같은 세션을 이어 엽니다. 미완료 · 실패 항목의 [터미널에서 이어 열기] 가 이 경로입니다.
5. 터미널을 열지 못하면(호스트 없음 · 터미널 프로그램 없음 · 요청 파일 없음) 패널은 이어 열기 명령(`resumeCommand`)을 복사하고 이유를 알립니다.

헤드리스 실행을 멈추는 일은 에이전트가 도구를 쓰는 도중일 수 있습니다. 세션 기록은 남아 있어 대화형으로 이어 갈 수 있지만, 쓰다 만 파일이 있는지는 이어 연 세션에서 확인합니다.

## 검수 촬영의 주소

에이전트가 메인 워크트리가 아닌 git 워크트리에서 고치면, 앱 탭의 개발 서버(보통 메인 워크트리)는 고치기 전 코드를 띄웁니다. 패널은 [검수 시작] 때 호스트에 `servers` 를 물어, 고친 코드를 띄운 서버의 주소에서 찍습니다.

- 호스트는 연결한 프로젝트에서 `git worktree list --porcelain` 으로 워크트리를, `lsof -nP -iTCP -sTCP:LISTEN` 으로 TCP 를 듣는 프로세스를, `lsof -d cwd`(없으면 `/proc/<pid>/cwd`)로 그 프로세스의 작업 폴더를 읽어, 워크트리마다 켜진 서버(포트와 워크트리 안의 폴더)를 돌려줍니다(`apps/runner/src/servers.mjs`).
- 패널은 항목 처리 기록의 `- 수정 위치:` 로 고친 워크트리를 찾고, 담은 주소의 서버와 같은 폴더(예: `apps/web`)에서 켠 그 워크트리의 서버 포트로 주소를 바꿉니다(`apps/extension/lib/review.ts` 의 `shotOrigin`). 그 워크트리에 켜진 서버가 없으면 찍지 않고 이유를 남깁니다.
- 화면 찍기(`captureVisibleTab`)는 `<all_urls>` 나 `activeTab` 이 있어야 하고, `activeTab` 은 앱 탭이 다른 주소(포트)로 옮기면 거둬집니다. 그래서 확장은 `<all_urls>` 를 기본 권한으로 받아 주소가 바뀌어도 바로 찍습니다. 이 권한은 화면 찍기에만 쓰고, 담기 도구(사이트 스크립트)는 localhost 와 사용자가 켠 사이트에만 등록합니다(`apps/extension/lib/connect.ts` 의 `enabledSites`, `background.ts` 의 `syncSiteScripts`). 사용자가 `chrome://extensions` 에서 사이트 액세스를 "클릭 시"로 줄이면, 패널은 다른 주소로 옮길 때마다 그 주소와 함께 툴바 아이콘을 눌러 달라고 기다렸다가 이어 찍습니다. 지금 주소에서 찍을 항목을 먼저 찍습니다.
- 러너가 없거나 답하지 않으면 담은 주소에서 찍고, 수정 위치가 연결한 폴더의 브랜치와 다르면 확인 창에 알립니다.

## 패널과 러너가 처음 만날 때

패널이 열리면 폴더 연결 여부와 관계없이 호스트에 `hello` 를 보냅니다.

1. 답이 없으면(호스트를 등록하지 않음) 러너 관련 UI 를 숨깁니다.
2. 답이 오면 러너가 설치된 것으로 보고, 폴더가 연결돼 있으면 `project-id` 를 만들거나 읽어 `hello { projectId }` 를 다시 보냅니다. 호스트는 연결한 프로젝트가 있는데 러너가 꺼져 있으면 이때 켜고, 이 표시를 가진 프로젝트가 연결돼 있는지(`linked`) 답합니다.
3. 연결되지 않았으면 폴더 연결 버튼 아래의 **에이전트도 연결** 체크박스(폴더를 처음 연결할 때) 또는 오른쪽 아래 [에이전트 연결](이미 연결한 폴더)이 보입니다. 누르면 `link { projectId, folderName }` 을 보냅니다.

### 폴더 찾기

패널은 브라우저 보안상 연결한 폴더의 이름만 알고 디스크 경로는 모릅니다. 그래서 경로 대신 `project-id` 표시로 찾습니다.

1. 이미 연결한 프로젝트 가운데 같은 표시가 있으면 그 폴더를 씁니다.
2. 없으면 홈 폴더 아래를 얕은 곳부터 찾습니다. 이미 연결한 프로젝트의 옆 폴더를 먼저 보고, 숨김 폴더 · `node_modules` · `Library` 같은 큰 폴더는 내려가지 않으며, macOS 가 접근 허용을 묻는 `Desktop` · `Documents` · `Downloads` 는 다른 곳을 다 본 뒤에 봅니다. 깊이와 시간에 제한이 있습니다.
3. 그래도 못 찾으면 macOS 폴더 선택 창으로 묻습니다. 고른 폴더의 표시가 다르면 연결하지 않습니다. 취소하면 조용히 그만둡니다.
4. 찾은 폴더를 `~/.pinproof/runner.json` 의 프로젝트에 더하고 러너를 켭니다. 몇 초 안에 상태 파일이 생기면 패널에 보내기 버튼이 나타납니다.

## 보안상 지키는 것

- **요청 글을 믿지 않음**: 누구든 `.pinproof/requests/` 에 파일을 넣을 수 있다고 봅니다. 러너는 요청의 글을 에이전트에게 넘기지 않고, 요청에 적힌 항목 파일 이름(`013.md` 꼴, 실제로 있는 파일만)으로 [프롬프트 복사] 와 같은 문구를 직접 만듭니다. 형식 버전이 다르거나 카테고리 이름에 줄바꿈이 있으면 실행하지 않고 실패로 남깁니다. 요청은 에이전트 실행 명령을 고를 수 없고, 명령은 `~/.pinproof/runner.json` 에서만 옵니다.
- **부를 수 있는 확장프로그램 제한**: Chrome 등록 파일의 `allowed_origins` 에 PinProof 의 고정 확장 ID 하나만 적습니다(`EXTENSION_ID`, manifest 의 `key` 로 정해짐).
- **호스트가 받는 값 제한**: 메시지는 `hello` · `link` · `open` · `launch` · `servers` 다섯 가지뿐이고, `projectId` · `requestId` 는 정해진 모양만, `launch` 의 항목은 실제로 있는 `NNN.md` 파일만 받습니다. 프롬프트 글은 받지 않고 호스트가 만듭니다. 폴더는 표시가 같은 곳만 연결합니다. `open` 은 연결한 프로젝트에 있는 요청만 열고, 터미널이 실행하는 것은 러너의 `watch` 하나뿐입니다(에이전트 명령은 `~/.pinproof/runner.json` 에서만 옴). `servers` 는 연결한 프로젝트의 워크트리와 듣는 포트만 읽고 아무것도 실행하거나 바꾸지 않습니다.
- **네트워크를 쓰지 않음**: 요청 · 상태는 파일로만 주고받습니다. `apps/runner` 도 로컬 퍼스트 검사(`npm run check:local-first`) 대상입니다. 에이전트 자체의 통신은 그 에이전트의 몫입니다.
- **헤드리스 권한**: 실행 도중에 승인을 물을 수 없어서, Claude Code 는 파일 수정만 미리 허용합니다(`--permission-mode acceptEdits`). 그 밖의 명령은 거절된 채로 진행합니다.

## 성능

- 러너는 확인 주기마다 연결한 프로젝트의 `requests/` 목록만 읽습니다. 요청이 없으면 하는 일이 거의 없습니다. 상태 파일은 주기보다 드물게(`HEARTBEAT_MS`) 고칩니다.
- 패널은 원래 하던 주기 갱신(항목 · 카테고리 · 기록 읽기)에 상태 파일 하나와 최근 요청 몇 개 읽기를 더합니다.
- 호스트는 메시지마다 켜졌다 꺼지는 작은 Node 프로세스입니다. 패널을 열 때, 연결할 때, 터미널을 열 때, 검수 촬영을 시작할 때만 불립니다. `servers` 의 `git` · `lsof` 는 각각 5초 안에 끝나지 않으면 버립니다.
- 진행 보기는 펼친 동안만 로그를 2초마다 읽고, 길면 끝부분만 읽습니다(`readRunnerLog`).
- 폴더 찾기는 처음 연결할 때 한 번이고, 깊이 · 시간 제한과 건너뛰는 폴더로 홈 폴더 전체를 훑지 않습니다.

## 업데이트 때 일어나는 일

1. `update-pinproof`(`update-local.mjs`)가 확장프로그램을 빌드한 뒤 `install-host` 를 실행합니다. 실행 파일과 Chrome 등록 파일을 지금 저장소의 코드로 다시 쓰고, 떠 있던 러너를 `SIGTERM` 으로 끕니다.
2. 사용자가 확장프로그램을 새로고침하고 패널을 열면 `hello` 가 새 코드의 러너를 켭니다. Chrome 을 다시 켤 필요는 없습니다(등록 파일은 부를 때마다 읽음).
3. 업데이트할 때 처리 중이던 요청은 다음 러너가 `failed` 로 바꿉니다. 다시 보내면 됩니다.
4. 요청 · 상태 파일의 형식이 바뀌면 `RUNNER_PROTOCOL` 을 올립니다. 확장프로그램과 러너의 버전이 어긋나면 패널은 [프롬프트 복사] 로 돌아가고, 러너는 다른 형식의 요청을 실패로 남깁니다.
5. 저장소 폴더를 옮기면 실행 파일이 옛 경로를 가리키므로 `update-pinproof` 를 다시 실행합니다.

지금은 macOS · Linux 만 지원합니다. Windows 는 Chrome 등록에 레지스트리가 필요해 아직 하지 않습니다.
