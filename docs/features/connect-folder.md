# 프로젝트 폴더 연결

연결 전 패널 가운데에는 가로로 찢겨 아랫부분이 조금 떨어진 작은 티켓이 있고, 연결하면 생기는 파일(`.pinproof/` 새로 만듦, `.git/info/exclude` 한 줄 추가, `.gitignore` 그대로)을 폴더 그림으로 보여 준다. 사용자가 티켓의 [프로젝트 폴더 연결]로 저장소 루트를 고르면 확인 창 없이 바로 연결되고, 익스텐션이 `.pinproof/WORKFLOW.md` 를 만들며, git 저장소면 `.git/info/exclude` 에 `.pinproof/` 를 넣는다. 팀이 함께 쓰는 `.gitignore` 와 프로젝트의 `.claude/commands/` 는 건드리지 않는다. 연결되면 티켓의 아랫부분이 제자리로 돌아와 붙고, 찢긴 결이 먼저 닿은 오른쪽부터 담기 화면 티켓과 같은 점선으로 바뀐 뒤, 티켓이 흐려지며 사라지고 담기 화면이 서서히 나타난다(동작 줄이기 설정이면 바로 넘어간다). 처리 절차의 새 버전이 있으면 패널에 [업데이트]가 뜬다. 데이터 정합성 점검 스킬 설치는 0.3.0 이후 빠졌다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 연결 전 티켓 `ConnectTicket`(`apps/extension/entrypoints/sidepanel/App.tsx`), `apps/extension/lib/connect.ts`, `apps/extension/lib/fs.ts`(`planSetup` · `applySetup` · `workflowStatus`), `apps/extension/lib/templates.ts`(처리 절차), `apps/extension/entrypoints/connect/main.ts`(별도 탭에서 고르기), `apps/extension/lib/keepFolder.ts` · `apps/extension/entrypoints/keeper/main.ts`(패널을 닫아도 권한 유지) |
| 값의 정본 | 티켓이 붙는 시간 `SEAL_MS` · 찢긴 결 `tearLine`(`apps/extension/entrypoints/sidepanel/App.tsx`), 처리 절차 버전 `WORKFLOW_VERSION`(`apps/extension/lib/templates.ts`), 폴더 이름 `apps/extension/lib/fs.ts` 위쪽 상수 |
| 검증 | E2E `apps/extension/tests/e2e/run.mjs` 의 연결 구역, 하네스 `connect()`(`.claude/skills/verify-pinproof/scripts/journeys/saving.mjs`), 권한 유지 `.claude/skills/verify-pinproof/scripts/journeys/keep-folder.mjs` |

## Sub-features

- `connect-ticket`: 연결 전에는 찢긴 티켓이 보이고, 연결하면 붙은 뒤 사라지며 카테고리 상자가 나타난다
- `connect-workflow`: 연결하면 버전 표시가 붙은 `.pinproof/WORKFLOW.md` 가 생긴다
- `connect-exclude`: git 저장소면 `.git/info/exclude` 끝에 `# PINProof` 블록이 붙고, `.gitignore` 는 그대로다
- `connect-no-command`: 프로젝트에 `.claude/commands/pinproof.md` 를 만들지 않는다
- `connect-no-skill`: 점검 스킬(`.claude/skills/trace-screen-data/`)을 설치하지 않고, 패널에 설치 안내도 없다
- `connect-keep`: 패널을 닫았다 열어도 연결이 이어진다. Chrome 을 껐다 켜거나 [새 버전 적용] 을 누른 뒤에는 [폴더 다시 연결] 을 한 번 누른다
- `workflow-update`: 옛 버전의 WORKFLOW.md 가 있으면 [업데이트]가 뜨고, 누르면 최신으로 바뀐다

## How to get to it (user POV)

- 패널 가운데 티켓의 [프로젝트 폴더 연결] 버튼(처음 열었을 때)
- 패널 위쪽의 "처리 절차 새 버전 · [업데이트]"(옛 버전이 있을 때)

## Driving it with verify-pinproof harness

Preconditions:

- `launch()` 직후, 아직 연결하지 않았다.

- **git 저장소처럼 연결.** `await h.connect({ gitRepo: true })`. 연결 전에 `.git/info/exclude` 와 `.gitignore` 를 두고 [프로젝트 폴더 연결]을 누른다. `.cat.current` 가 보인다.
- **WORKFLOW 확인.** `await h.readOpfs('.pinproof/WORKFLOW.md')` 가 `<!-- pinproof-workflow v` 로 시작하고 `# PINProof 처리 절차` 를 담는다.
- **무시 설정 확인.** `await h.readOpfs('.git/info/exclude')` 가 `'# git ls-files --others\n*~\n\n# PINProof\n.pinproof/\n'` 이고, `await h.readOpfs('.gitignore')` 는 `'node_modules\n'` 그대로다.
- **커맨드 없음.** `await h.readOpfs('.claude/commands/pinproof.md')` 가 `null` 이다.
- **점검 스킬 없음.** `await h.readOpfs('.claude/skills/trace-screen-data/SKILL.md')` 가 `null` 이고, 패널에 `.skill-offer` · `.skill-update` 가 없다.
- **업데이트.** 옛 버전으로 바꿔 둔다. `await h.writeOpfs('.pinproof/WORKFLOW.md', '# PINProof 처리 절차 (옛 버전)\n')`. `await h.panel.locator('.wf-update').waitFor({ timeout: 8000 })` 로 안내가 뜨면 `await h.panel.locator('.wf-update').getByRole('button', { name: '업데이트' }).click()`. 확인 창은 `dialogs` 가 수락한다. 다시 읽은 WORKFLOW.md 에 `재처리` 가 있고 `.wf-update` 는 사라진다.
- **권한 유지.** `keep-folder.mjs` 가 디스크의 임시 폴더를 실제 사이드 패널에 끌어다 놓아 핸들을 저장하고(폴더 선택 창 대역), `pressIcon({ inPanel })` 로 닫고 열기를 되풀이하며 [폴더 다시 연결] 이 나오는지와 md 가 디스크에 쓰이는지 본다.
- **증거.** 연결 전후 `h.snap()`, `close()` 가 내보낸 `opfs/.pinproof/WORKFLOW.md`.

헬퍼 여정으로는 `connect()` 까지만 돌렸다(`journeys/saving.mjs`). 나머지 단계는 run.mjs 의 `// ---------- 연결 ----------` 구역에서 통과한 조작이다.

## Gotchas

- OPFS 대역에서는 폴더 선택 창이 없다. 실제 폴더에서는 사용자가 저장소 루트를 직접 고른다. 연결 자체에는 확인 창이 없고, 예전 `.bugnotes/` 가 있을 때만 옮길지 묻는다(OPFS 모드는 이것도 건너뛴다).
- 연결 알림은 `"" 폴더에 연결했습니다.` 처럼 폴더 이름이 비어 나온다. OPFS 루트에 이름이 없어서 그렇고, 버그로 보고하지 않는다.
- `gitRepo: true` 없이 연결하면 `.git` 이 없어 exclude 단계가 생략된다. 무시 설정을 볼 때는 반드시 켠다.
- git 워크트리(`.git` 이 파일)에서는 무시 설정을 쓸 수 없다. 이 대역으로는 그 경우를 만들 수 없다.
- OPFS 는 권한이 풀리지 않아 `connect-keep` 을 확인할 수 없다. 또 확장 페이지를 일반 탭이나 팝업 창으로 열었다 닫으면(하네스의 팝업 패널, `connect.html`) Chrome 이 권한을 거두므로, 이 확인 전에 팝업 패널을 닫는다.
- [업데이트] 안내는 주기 확인 뒤에 뜬다. 고정 대기 대신 `.wf-update` 를 최대 8초 기다린다.
