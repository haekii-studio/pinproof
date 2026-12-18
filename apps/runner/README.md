# PinProof 러너

PinProof 확장프로그램 패널의 보내기를 받아, 설정에서 고른 에이전트를 내 컴퓨터에서 실행하는 프로그램입니다. 이 문서는 실행 · 개발 방법만 다룹니다.

- 동작 원리(패널 · Chrome 호스트 · 러너의 역할, 요청 상태, 폴더 찾기, 보안, 업데이트): [docs/architecture/runner.md](../../docs/architecture/runner.md)
- 설치 · 업데이트와 에이전트 연결: [docs/guides/install-update.md](../../docs/guides/install-update.md)
- 왜 러너 방식인지: [docs/decisions/runner.md](../../docs/decisions/runner.md)

> 시제품입니다. 지금은 Claude Code(`claude -p`)만 기본 설정에 들어 있고, macOS · Linux 만 지원합니다.

## 실행

저장소 루트에서 `npm run runner -- <명령>` 으로 실행합니다. Node.js 버전은 `package.json` 의 `engines` 를 따르고, 쓸 에이전트 CLI(예: `claude`)는 미리 로그인해 둡니다. 보통은 직접 실행할 일이 없습니다(설치는 `update-pinproof`, 연결은 패널, 켜기는 Chrome 이 합니다).

| 명령 | 하는 일 |
| --- | --- |
| `install-host` · `uninstall-host` | Chrome 에 러너 등록 · 지우기(Native Messaging). 등록하면 떠 있던 러너를 꺼서 다음에 새 코드로 켜지게 한다 |
| `link [폴더]` · `unlink [폴더]` | 프로젝트 연결 · 끊기(기본: 지금 폴더). 패널의 에이전트 연결과 같은 설정을 고친다 |
| `list` | 설정 파일 위치, 고른 에이전트, 연결한 프로젝트 |
| `agent [이름]` | 요청을 처리할 에이전트 고르기 |
| `start` | 요청을 기다리며 처리(Ctrl+C 로 끔). 로그를 보며 직접 돌릴 때 쓴다 |
| `servers [폴더]` | 그 저장소의 워크트리마다 켜진 개발 서버의 포트(`*` 는 메인 워크트리). 검수 촬영이 같은 값을 호스트의 `servers` 메시지로 받아 고친 코드를 띄운 주소에서 찍는다 |
| `watch <폴더> <요청 id>` | 요청 하나의 진행을 실시간으로 보여 준다. 처리 중에 Ctrl+C 를 누르면 에이전트를 멈추고 같은 세션을 대화형(`open`)으로 연다. 끝난 요청이면 Enter 로 이어 연다. 패널의 [터미널에서 열기] 가 이 명령을 터미널 새 창으로 켠다 |

## 에이전트 설정

설정은 `~/.pinproof/runner.json` 입니다. 에이전트마다 실행 명령을 적고, `{prompt}` · `{sessionId}` 는 실행할 때 바뀝니다. `resume` 이 있으면 같은 프로젝트의 다음 요청은 앞 세션을 이어서 실행하고, `open` 은 사용자가 그 세션을 터미널에서 대화형으로 이어 여는 명령, `desktop` 은 Claude 앱에서 이어 여는 명령, `interactive` 는 패널의 보내는 곳이 터미널일 때 새 대화형 세션을 여는 명령입니다.

```json
{
  "agent": "claude",
  "agents": {
    "claude": {
      "start": ["claude", "-p", "{prompt}", "--session-id", "{sessionId}", "--permission-mode", "acceptEdits", "--output-format", "stream-json", "--verbose"],
      "resume": ["claude", "-p", "{prompt}", "--resume", "{sessionId}", "--permission-mode", "acceptEdits", "--output-format", "stream-json", "--verbose"],
      "open": ["claude", "--resume", "{sessionId}"],
      "desktop": ["claude", "--desktop", "--resume", "{sessionId}"],
      "interactive": ["claude", "{prompt}"]
    }
  },
  "projects": ["/Users/me/my-app"]
}
```

기본값의 정본은 `src/runner.mjs` 의 `DEFAULT_AGENTS` 입니다. stream-json 출력은 한 줄에 이벤트 하나를 바로 내서 처리 중에도 진행을 볼 수 있고, 진행 줄 해석은 패널과 함께 쓰는 `packages/shared/src/agentLog.mjs` 에 있습니다. 예전 기본 명령(stream-json 없음)이 그대로 저장돼 있으면 읽을 때 지금 기본값으로 바꿉니다. 다른 에이전트는 헤드리스 실행 명령을 `agents` 에 더하고 `agent <이름>` 으로 고릅니다.

## 개발

```bash
npm --workspace=@pinproof/runner run test
```

요청 · 상태 파일의 약속은 `src/protocol.mjs` 와 `packages/shared/src/runner.ts` 에 함께 있고, `apps/extension/tests/runnerProtocol.test.ts` 가 둘이 같은지 확인합니다. 브라우저까지 이은 확인은 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/agent-link.mjs` 로 합니다.
