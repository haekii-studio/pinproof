# 에이전트 연결과 보내기

러너를 등록한 컴퓨터에서는 폴더를 연결하기 전 티켓에 [에이전트도 연결] 카드(체크 칸, 기본 켬)가 보이고, 켠 채 연결하면 러너가 디스크의 같은 폴더를 찾아 연결하고 켜진다. 이미 연결한 폴더가 러너에 연결되지 않았으면 패널 오른쪽 아래, 버전 줄 끝에 [에이전트 연결] 이 보인다. 러너가 켜져 있으면 카테고리 머리에 복사 · 보내기 아이콘 버튼 두 개가 보이고, 보내기는 `.pinproof/requests/` 에 요청 파일을 쓴다. 러너가 처리를 끝내면 패널에 알림이 뜬다. 러너가 없거나 꺼져 있으면 [프롬프트] 복사 버튼 하나만 보인다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/extension/entrypoints/sidepanel/usePinProof.ts`(`probeRunner` · `linkRunner` · `sendCategory` · `stopRunnerRequest`), `apps/extension/entrypoints/sidepanel/App.tsx`(`ConnectionBar` · `CategorySection` · 패널 끝), `apps/extension/lib/runnerHost.ts`, `apps/runner/src/native.mjs`, `apps/runner/src/runner.mjs`, `apps/runner/src/watch.mjs`(`stopRequest`) |
| 값의 정본 | 파일 이름 · 형식 버전 · 연결 표시가 낡았다고 보는 시간: `packages/shared/src/runner.ts`, 러너 쪽은 `apps/runner/src/protocol.mjs` |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/agent-link.mjs`, `apps/runner/test/native.test.mjs`, `apps/runner/test/runner.test.mjs`, `apps/runner/test/watch.test.mjs`, `apps/extension/tests/runnerProtocol.test.ts` |

동작 원리는 [러너](../architecture/runner.md)에 있습니다.

## Sub-features

- `agent-link-hidden`: 러너를 등록하지 않았으면 체크박스와 [에이전트 연결] 이 없다
- `agent-link-checkbox`: 러너를 등록하면 Chrome 을 다시 켜지 않아도 연결 전 티켓에 [에이전트도 연결] 카드가 켜진 채 보인다
- `agent-link-connect`: 체크한 채 폴더를 연결하면 "에이전트를 연결했습니다" 알림, 러너 설정에 디스크 폴더가 들어가고 러너가 켜져 그 폴더에 연결 표시를 쓴다
- `agent-link-button`: 연결한 폴더가 러너에 연결되지 않았으면 버전 줄 오른쪽 끝에 [에이전트 연결] 이 있고, 누르면 연결되고 사라진다
- `agent-send-hidden`: 러너 연결 표시가 없거나 낡았으면 보내기 버튼이 없고 [프롬프트] 복사 버튼만 있다
- `agent-send-buttons`: 연결 표시가 최근이면 카테고리 머리에 복사 · 보내기(`<에이전트>에게 보내기`) 아이콘 버튼이 있다
- `agent-send`: 보내기를 누르면 "보냈습니다" 알림, 대기 항목 파일 이름을 담은 `queued` 요청 파일이 생기고 항목에 넘김 표시가 붙는다
- `agent-send-pending`: 그 카테고리의 요청이 끝나기 전에는 보내기 자리에 스피너가 돌고, 누르면 보내는 대신 진행을 펼친다(`claude 진행 보기`)
- `agent-progress`: 펼친 진행은 요청 로그를 2초마다 읽어 시작 · 말 · 도구 호출 · 도구 오류 줄을 보여 준다. 시작 전이면 "차례를 기다리는 중입니다." 한 줄
- `agent-terminal`: 진행의 [터미널에서 열기] 는 호스트가 터미널 새 창에서 러너의 `watch` 를 켜고 "터미널을 열었습니다" 알림. 창에도 같은 진행 줄이 나오고, 처리 중 Ctrl+C 는 멈추고 같은 세션을 대화형으로 연다(이 부분은 `apps/runner/test/watch.test.mjs` 가 확인)
- `agent-stop`: 진행에 [멈추기] 가 있다. 기다리던 요청이면 호스트가 요청을 바로 `incomplete`(`stopped`, 항목 전부 미완료)로 끝내고 "보내기를 취소했습니다". 처리 중이면 요청에 `stoppedAt` 을 쓰고 에이전트(`agentPid`)에 SIGTERM 을 보낸 뒤 "멈추는 중입니다", 러너가 끝을 받아 실패 대신 `incomplete`(`stopped`)로 쓴다. 멈춤으로 끝나면 "처리를 멈췄습니다" 알림, 완료되지 않은 항목의 머리 표시가 멈춤이고 다시 보낼 수 있다
- `agent-send-item`: 연결 표시가 최근이면 펼친 항목의 버튼 줄 오른쪽에도 복사 · 보내기 아이콘이 있고, 보내기는 그 항목 파일 하나만 담은 요청을 만든다. 그 항목이 든 요청이 끝나기 전에는 스피너 · 진행 보기 버튼이고 누르면 그 항목 안에 진행이 펼쳐진다
- `send-target`: 폴더가 에이전트에 연결돼 있으면 버전 줄 오른쪽 끝에 **보내는 곳**(백그라운드 · 터미널 · Claude 앱) 선택 칸이 있다. 기본은 백그라운드이고, 고른 값은 새로고침해도 남는다. 터미널 · Claude 앱이면 러너 연결 표시가 없어도 보내기가 보이고 이름이 `Claude에게 보내기` 다
- `send-target-terminal`: 터미널로 보내면 "터미널에서 열었습니다", 호스트가 터미널 새 창에서 프로젝트 폴더의 대화형 `claude "<프롬프트>"` 를 켠다
- `send-target-desktop`: Claude 앱으로 보내면 "Claude 앱에서 열었습니다", 호스트가 `claude://code/new?folder=…&q=…` 를 연다. 다시 보낸 항목은 앞의 미완료 · 실패 표시가 사라진다(`launched` 기록)
- `agent-send-done`: 요청이 `done` 이 되면 "처리를 마쳤습니다"
- `agent-send-incomplete`: 요청이 `incomplete` 가 되면 "미완료로 끝났습니다"(일부 완료면 "(완료 N건 · 미완료 M건)") 경고, 완료되지 않은 항목의 머리 표시가 넘김 대신 미완료(테두리)가 되고, 펼친 항목에 에이전트의 마지막 말과 [터미널에서 이어 열기] 가 보인다. 누르면 터미널 새 창에서 그 요청의 `watch` 가 열리고(Enter 로 같은 세션 이어 열기), 열 수 없으면 `resumeCommand` 를 복사한다. 다시 보낼 수 있다
- `agent-send-failed`: 요청이 `failed` 가 되면 "처리가 실패했습니다" 경고, 머리 표시가 실패(칠함), 펼친 항목에 오류와 마지막 출력

## How to get to it (user POV)

- 소스 빌드(`update-pinproof`) 또는 `npm run runner -- install-host` 로 러너를 등록한 뒤 패널을 연다
- 처음 폴더를 연결할 때: 연결 전 티켓의 [에이전트도 연결] 카드
- 이미 연결한 폴더: 패널 오른쪽 아래 [에이전트 연결]
- 보내기: 카테고리 머리의 종이비행기 아이콘, 항목 하나만은 펼친 항목의 버튼 줄 오른쪽 종이비행기 아이콘

## Driving it with verify-pinproof harness

Preconditions:

- `launch()` 직후, 아직 연결하지 않았다.
- 러너는 임시 폴더를 쓴다. 여정이 `import` 전에 `PINPROOF_RUNNER_HOME` 과 `PINPROOF_SEARCH_ROOT` 를 임시 폴더로 바꾸고, 찾기 폴더 안에 `.pinproof/runner/project-id` 를 가진 디스크 폴더를 만든다.

- **등록.** `installHost({ dirs: [path.join(h.profile, 'NativeMessagingHosts')] })`. 실제 설치와 같은 실행 파일 · 등록 파일을 이 프로필에만 쓴다.
- **같은 표시.** `await h.writeOpfs('.pinproof/runner/project-id', ID)` 로 패널 폴더(OPFS)에 디스크 폴더와 같은 표시를 두고 `await h.panel.reload()`. `panel.getByLabel('에이전트도 연결')` 이 보이고 체크되어 있다.
- **연결.** `await h.connect()`. 알림 "에이전트를 연결했습니다", `loadConfig().projects` 에 디스크 폴더, `runnerPid()` 가 값을 가진다.
- **[에이전트 연결].** `saveConfig({ ...loadConfig(), projects: [] })` 뒤 새로고침하면 `getByRole('button', { name: '에이전트 연결' })` 이 `.version` 과 같은 높이, 패널 오른쪽 끝에 있다. 누르면 사라진다.
- **보내기.** 항목 하나를 담고(`toolbar.element` → `app.click('h1')` → `confirmPopover`), OPFS 에 최근 시각의 `.pinproof/runner/status.json` 을 쓴다. `getByRole('button', { name: 'claude에게 보내기' })` 가 나타나면 누른다. `await h.readOpfs('.pinproof/requests/')` 의 파일 하나가 `state: queued`, `items: ['001.md']` 다.
- **진행.** 보낸 뒤 `.cat-acts .cat-send` 의 `aria-label` 이 `claude 진행 보기`, `aria-busy="true"`. 누르면 `.cat .agent-live` 에 "차례를 기다리는 중입니다." OPFS 와 디스크 폴더 양쪽에 stream-json 로그(`.pinproof/runner/logs/<id>.log`)와 `state: running`, `log` 를 가진 요청을 쓰면 `.line.tool` 두 줄과 `.line.error` 가 보인다.
- **터미널.** 여정은 등록 전에 PATH 앞에 대역 `x-terminal-emulator`(받은 스크립트를 실행하고 출력을 파일에 씀)를 둔다. [터미널에서 열기] 를 누르면 알림 "터미널을 열었습니다", 그 파일에 `[Read] …` · `[Bash] …` · "처리 미완료". 디스크 쪽 요청은 끝난 상태로 둬서 `watch` 가 바로 끝나게 한다.
- **끝남.** 그 요청 파일을 `state: done`(`completed: ['001.md']`)으로 고쳐 쓰면 알림 "처리를 마쳤습니다".
- **미완료.** 항목 하나만 보낸 요청을 `state: incomplete`, `incomplete: ['001.md']`, `message`, `resumeCommand` 로 고쳐 쓰면 경고 "미완료로 끝났습니다", 그 줄의 `.tag.stopped.incomplete` 가 "미완료", `.agent-msg` 에 message. `getByRole('button', { name: '터미널에서 이어 열기' })` 의 `title` 이 resumeCommand 이고, 누르면 알림 "이어 열기 명령을 복사했습니다".
- **실패.** 같은 요청을 `state: failed`, `error` 로 고쳐 쓰면 경고 "처리가 실패했습니다", `.tag.stopped.failed` 가 "실패", `.agent-error` 에 error.
- **멈추기.** 백그라운드로 다시 고르고 항목을 보낸 뒤, 생긴 `queued` 요청을 디스크 폴더에도 쓴다(호스트는 디스크 쪽 요청을 고침). 진행의 `getByRole('button', { name: '멈추기' })` 를 누르면 알림 "보내기를 취소했습니다", 디스크 요청이 `state: incomplete`, `stopped: true`. 그 내용을 OPFS 에 옮겨 쓰면 알림 "처리를 멈췄습니다", `.tag.stopped.incomplete` 가 "멈춤". 다음 요청은 양쪽에 `state: running`, `agentPid`(여정이 켠 `node` 프로세스)로 쓰고, 진행에 "시작하는 중입니다." 가 보인 뒤 누르면 알림 "멈추는 중입니다", 그 프로세스가 SIGTERM 으로 끝나고 디스크 요청에 `stoppedAt` 이 남는다(상태는 러너가 끝을 받아 바꿈).
- **보내는 곳.** 여정은 PATH 앞에 대역 `claude`(받은 인자를 출력)와 `xdg-open`(받은 링크를 파일에 씀)도 두고, 디스크 폴더에 `.pinproof/items/001.md` 를 둔다(호스트가 확인함). `getByLabel('보내는 곳')` 을 `terminal` 로 고르고 항목의 보내기를 누르면 대역 터미널 출력에 `claude args: …items/001.md`, `desktop` 이면 링크 파일에 `claude://code/new` · `folder` · `q`. 새로고침해도 `desktop` 이 남는다.
- **증거.** `checkbox` · `link-button` · `send-buttons` · `progress` · `done` · `incomplete` · `failed` · `send-target` · `stop-button` · `stopped` 스냅샷, `close()` 가 내보낸 `opfs/.pinproof/requests/`.

## Gotchas

- 패널의 폴더가 OPFS 라서 러너가 디스크 폴더에 쓰는 연결 표시와 요청 처리를 패널이 볼 수 없다. 보내기 단계는 OPFS 에 상태 · 요청 파일을 직접 써서 흉내 낸다. 실제 에이전트 실행은 이 여정으로 증명하지 않는다(`apps/runner/test/runner.test.mjs` 가 가짜 에이전트로 확인).
- 대역 터미널에는 키보드가 없다(`< /dev/null`). 처리 중 Ctrl+C 로 멈추고 대화형으로 여는 흐름은 러너 테스트가 확인한다.
- 요청 id 는 초 단위다. 같은 항목을 앞 단계와 같은 초에 다시 보내면 어느 요청이 마지막인지 정해지지 않아 머리 표시가 흔들린다. 여정은 다시 보내기 전에 1초 넘게 기다린다.
- 처리 중 멈춤의 마지막 상태(`incomplete` · `stopped`)는 러너가 쓴다. 여정의 러너는 OPFS 요청을 보지 못하므로 이 부분은 `apps/runner/test/watch.test.mjs` 가 가짜 에이전트로 확인한다.
- 여정 중간에 패널을 새로고침해서 `clipboard()` 가로채기가 풀린다. 복사는 알림으로 확인한다.
- 연결 표시는 `RUNNER_STALE_MS` 가 지나면 낡은 것으로 본다. 오래 걸리는 단계 뒤에는 상태 파일을 다시 쓴다.
- 폴더 목록은 `readOpfs('.pinproof/requests/')` 처럼 끝에 `/` 를 붙여야 이름 목록(쉼표로 이음)을 돌려준다.
- 여정이 끝나면 러너 프로세스를 직접 끈다(`runnerPid()` 에 `SIGTERM`). 안 끄면 임시 폴더를 지운 뒤에도 남는다.
- macOS 폴더 선택 창과 접근 허용 창은 이 대역으로 볼 수 없다. Linux 에서는 폴더를 못 찾으면 선택 창 대신 오류를 돌려준다.
