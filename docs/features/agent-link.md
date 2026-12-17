# 에이전트 연결과 보내기

러너를 등록한 컴퓨터에서는 폴더를 연결하기 전 티켓에 [에이전트도 연결] 카드(체크 칸, 기본 켬)가 보이고, 켠 채 연결하면 러너가 디스크의 같은 폴더를 찾아 연결하고 켜진다. 이미 연결한 폴더가 러너에 연결되지 않았으면 패널 오른쪽 아래, 버전 줄 끝에 [에이전트 연결] 이 보인다. 러너가 켜져 있으면 카테고리 머리에 복사 · 보내기 아이콘 버튼 두 개가 보이고, 보내기는 `.pinproof/requests/` 에 요청 파일을 쓴다. 러너가 처리를 끝내면 패널에 알림이 뜬다. 러너가 없거나 꺼져 있으면 [프롬프트] 복사 버튼 하나만 보인다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/extension/entrypoints/sidepanel/usePinProof.ts`(`probeRunner` · `linkRunner` · `sendCategory`), `apps/extension/entrypoints/sidepanel/App.tsx`(`ConnectionBar` · `CategorySection` · 패널 끝), `apps/extension/lib/runnerHost.ts`, `apps/runner/src/native.mjs`, `apps/runner/src/runner.mjs` |
| 값의 정본 | 파일 이름 · 형식 버전 · 연결 표시가 낡았다고 보는 시간: `packages/shared/src/runner.ts`, 러너 쪽은 `apps/runner/src/protocol.mjs` |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/agent-link.mjs`, `apps/runner/test/native.test.mjs`, `apps/runner/test/runner.test.mjs`, `apps/extension/tests/runnerProtocol.test.ts` |

동작 원리는 [러너](../architecture/runner.md)에 있습니다.

## Sub-features

- `agent-link-hidden`: 러너를 등록하지 않았으면 체크박스와 [에이전트 연결] 이 없다
- `agent-link-checkbox`: 러너를 등록하면 Chrome 을 다시 켜지 않아도 연결 전 티켓에 [에이전트도 연결] 카드가 켜진 채 보인다
- `agent-link-connect`: 체크한 채 폴더를 연결하면 "에이전트를 연결했습니다" 알림, 러너 설정에 디스크 폴더가 들어가고 러너가 켜져 그 폴더에 연결 표시를 쓴다
- `agent-link-button`: 연결한 폴더가 러너에 연결되지 않았으면 버전 줄 오른쪽 끝에 [에이전트 연결] 이 있고, 누르면 연결되고 사라진다
- `agent-send-hidden`: 러너 연결 표시가 없거나 낡았으면 보내기 버튼이 없고 [프롬프트] 복사 버튼만 있다
- `agent-send-buttons`: 연결 표시가 최근이면 카테고리 머리에 복사 · 보내기(`<에이전트>에게 보내기`) 아이콘 버튼이 있다
- `agent-send`: 보내기를 누르면 "보냈습니다" 알림, 대기 항목 파일 이름을 담은 `queued` 요청 파일이 생기고 항목에 넘김 표시가 붙는다
- `agent-send-pending`: 그 카테고리의 요청이 끝나기 전에는 보내기가 꺼져 있다
- `agent-send-item`: 연결 표시가 최근이면 펼친 항목의 버튼 줄 오른쪽에도 복사 · 보내기 아이콘이 있고, 보내기는 그 항목 파일 하나만 담은 요청을 만든다. 그 항목이 든 요청이 끝나기 전에는 꺼져 있다
- `agent-send-done`: 요청이 `done` 이 되면 "처리를 마쳤습니다"
- `agent-send-incomplete`: 요청이 `incomplete` 가 되면 "미완료로 끝났습니다"(일부 완료면 "(완료 N건 · 미완료 M건)") 경고, 완료되지 않은 항목의 머리 표시가 넘김 대신 미완료(테두리)가 되고, 펼친 항목에 에이전트의 마지막 말과 [터미널에서 이어 열기] 가 보인다. 누르면 `resumeCommand` 를 복사한다. 다시 보낼 수 있다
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
- **끝남.** 그 요청 파일을 `state: done`(`completed: ['001.md']`)으로 고쳐 쓰면 알림 "처리를 마쳤습니다".
- **미완료.** 항목 하나만 보낸 요청을 `state: incomplete`, `incomplete: ['001.md']`, `message`, `resumeCommand` 로 고쳐 쓰면 경고 "미완료로 끝났습니다", 그 줄의 `.tag.stopped.incomplete` 가 "미완료", `.agent-msg` 에 message. `getByRole('button', { name: '터미널에서 이어 열기' })` 의 `title` 이 resumeCommand 이고, 누르면 알림 "이어 열기 명령을 복사했습니다".
- **실패.** 같은 요청을 `state: failed`, `error` 로 고쳐 쓰면 경고 "처리가 실패했습니다", `.tag.stopped.failed` 가 "실패", `.agent-error` 에 error.
- **증거.** `checkbox` · `link-button` · `send-buttons` · `done` · `incomplete` · `failed` 스냅샷, `close()` 가 내보낸 `opfs/.pinproof/requests/`.

## Gotchas

- 패널의 폴더가 OPFS 라서 러너가 디스크 폴더에 쓰는 연결 표시와 요청 처리를 패널이 볼 수 없다. 보내기 단계는 OPFS 에 상태 · 요청 파일을 직접 써서 흉내 낸다. 실제 에이전트 실행은 이 여정으로 증명하지 않는다(`apps/runner/test/runner.test.mjs` 가 가짜 에이전트로 확인).
- 여정 중간에 패널을 새로고침해서 `clipboard()` 가로채기가 풀린다. 복사는 알림으로 확인한다.
- 연결 표시는 `RUNNER_STALE_MS` 가 지나면 낡은 것으로 본다. 오래 걸리는 단계 뒤에는 상태 파일을 다시 쓴다.
- 폴더 목록은 `readOpfs('.pinproof/requests/')` 처럼 끝에 `/` 를 붙여야 이름 목록(쉼표로 이음)을 돌려준다.
- 여정이 끝나면 러너 프로세스를 직접 끈다(`runnerPid()` 에 `SIGTERM`). 안 끄면 임시 폴더를 지운 뒤에도 남는다.
- macOS 폴더 선택 창과 접근 허용 창은 이 대역으로 볼 수 없다. Linux 에서는 폴더를 못 찾으면 선택 창 대신 오류를 돌려준다.
