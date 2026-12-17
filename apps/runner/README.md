# PinProof 러너

PinProof 확장프로그램 패널의 [보내기] 를 받아, 설정에서 고른 에이전트를 내 컴퓨터에서 실행하는 작은 프로그램입니다. 네트워크를 쓰지 않고, 요청과 상태는 프로젝트의 `.pinproof/` 파일로 주고받습니다(#13).

> 시제품입니다. 지금은 Claude Code(`claude -p`)만 기본 설정에 들어 있고, macOS 자동 실행은 아직 실제 Mac 에서 확인하지 않았습니다.

## 처음 한 번 설정

저장소 루트에서 실행합니다. Node.js 22.12 이상과, 쓸 에이전트 CLI(예: `claude`)의 로그인이 필요합니다.

```bash
npm run runner -- link ~/my-app        # PinProof 패널에서 연결한 프로젝트 폴더
npm run runner -- install-service      # macOS: 로그인할 때 러너가 자동으로 켜지게
```

자동 실행 없이 직접 켜려면 `npm run runner -- start` 를 실행해 둡니다.

러너가 켜져 있으면 패널의 카테고리 머리에 아이콘 버튼 두 개(복사 · 보내기)가 보입니다. 러너가 꺼져 있으면 지금처럼 [프롬프트 복사] 만 보입니다.

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `link [폴더]` · `unlink [폴더]` | 프로젝트 연결 · 끊기(기본: 지금 폴더) |
| `list` | 설정 파일 위치, 고른 에이전트, 연결한 프로젝트 |
| `agent [이름]` | 요청을 처리할 에이전트 고르기 |
| `start` | 요청을 기다리며 처리(Ctrl+C 로 끔) |
| `install-service` · `uninstall-service` | macOS 자동 실행 켜기 · 끄기 |

## 에이전트 설정

설정은 `~/.pinproof/runner.json` 입니다. 에이전트마다 실행 명령을 적고, `{prompt}` · `{sessionId}` 는 실행할 때 바뀝니다. `resume` 이 있으면 같은 프로젝트의 다음 요청은 앞 세션을 이어서 실행합니다.

```json
{
  "agent": "claude",
  "agents": {
    "claude": {
      "start": ["claude", "-p", "{prompt}", "--session-id", "{sessionId}", "--permission-mode", "acceptEdits"],
      "resume": ["claude", "-p", "{prompt}", "--resume", "{sessionId}", "--permission-mode", "acceptEdits"]
    }
  },
  "projects": ["/Users/me/my-app"]
}
```

다른 에이전트는 헤드리스 실행 명령을 `agents` 에 더하고 `agent <이름>` 으로 고릅니다.

## 동작

```
[패널 보내기] → .pinproof/requests/<id>.json (queued)
[러너] 1.5초마다 확인 → running 으로 바꾸고 에이전트 실행 → done | failed
[에이전트] .pinproof/WORKFLOW.md 대로 처리 → 항목 md 에 결과 기록
[패널] 5초마다 읽어 반영, 끝나면 알림
```

- 프로젝트마다 한 번에 하나씩, 보낸 순서대로 처리합니다. 처리 중에 더 보내면 줄을 섰다가 같은 세션을 이어서 처리합니다.
- 에이전트에게 넘기는 지시는 요청 파일의 글이 아니라, 요청에 적힌 항목 파일 목록으로 러너가 만듭니다([프롬프트 복사] 와 같은 문구).
- 연결 표시는 `.pinproof/runner/status.json`, 세션은 `session.json`, 실행 로그는 `.pinproof/runner/logs/<요청 id>.log` 에 남습니다.
- 헤드리스 실행은 도중에 승인을 물을 수 없어서, Claude Code 는 파일 수정만 미리 허용합니다(`acceptEdits`). 그 밖의 명령은 거절된 채로 진행합니다.

## 개발

```bash
npm --workspace=@pinproof/runner run test
```

요청 · 상태 파일의 약속은 `src/protocol.mjs` 와 `packages/shared/src/runner.ts` 에 함께 있고, `apps/extension/tests/runnerProtocol.test.ts` 가 둘이 같은지 확인합니다.
