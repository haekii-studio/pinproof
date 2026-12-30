# PINProof 서버 연결과 넘길 때 보내기

패널 바닥 버전 줄 오른쪽(에이전트 연결 · 보내는 곳이 있으면 그 왼쪽)에 [서버 연결] 이 있다. 누르면 서버 주소와 토큰을 넣는 창이 뜨고, 지금 항목으로 만든 보낼 내용을 펼쳐 볼 수 있다. 연결하면 그 뒤로 항목을 넘길 때(프롬프트 복사 · 보내기) 항목마다, 패널에서 승인 · 반려할 때 판정마다 사건 하나가 그 서버로만 간다. 기본은 미연결이고, 미연결이면 아무것도 보내지 않는다. 보내지 못하면 쌓아 두었다가 다시 보내고, 넘기기는 전송과 상관없이 그대로 된다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/extension/lib/collect.ts`(사건 만들기 · 설정 · 대기열 · 전송), `apps/extension/entrypoints/sidepanel/useCollect.ts`(연결 · 끄기 · 다시 보내기), `apps/extension/entrypoints/sidepanel/usePinProof.ts`(`markSent` 에서 넘길 때 보냄), `apps/extension/entrypoints/sidepanel/App.tsx`(`ServerConnect`) |
| 값의 정본 | 보내는 필드: [넘긴 항목의 원문 수집](../decisions/collection.md) 결정 1 · 4 · 5 · 6, 코드는 `apps/extension/lib/collect.ts` 의 `buildHandoffEvent` · `buildVerdictEvent` 와 원인을 고르는 `apps/extension/lib/review.ts` 의 `causeOf` · 규칙을 고르는 `sentRulesOf`(서버가 받는 쪽은 `apps/server/src/fields.mjs`). 대기열 상한 · 한 번에 보내는 수: `collect.ts` 의 `MAX_QUEUE` · `BATCH_SIZE`, 다시 보내는 주기: `useCollect.ts` 의 `RETRY_MS`. 저장 키: `collect.ts` 의 `SETTINGS_KEY` · `QUEUE_KEY` |
| 검증 | `apps/extension/tests/collect.test.ts`, 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/server-connect.mjs`(실제 `apps/server` 를 띄워 MCP 로 확인, `PINPROOF_SERVER_IMAGE=<이미지>` 를 주면 그 Docker 이미지의 컨테이너로 확인) |

서버 쪽 동작은 [PINProof 서버](../architecture/server.md)에 있습니다.

## Sub-features

- `archive-link`: 버전 줄 위의 [Archive 이동] 은 연결한 서버가 여는 PINProof Archive(`packages/shared/src/server-address.ts` 의 `archiveUrl`)를 새 탭으로 연다. 서버를 연결한 동안에만 보이고, 서버가 꺼져 있으면 열리지 않는다
- `default-off`: 처음에는 [서버 연결] 이고, 연결 전에 넘긴 항목은 보내지 않는다
- `pop-inside`: 버튼 오른쪽에 에이전트 연결 · 보내는 곳이 있어도 창이 패널 안에 다 보인다
- `preview`: 연결 창의 [보내는 내용] 을 펼치면 지금 항목으로 만든 사건이 보인다. 메모 · 기대 · 담은 대상의 글자와 태그 · 카테고리는 있고, 주소 · 선택자 · 소스 위치 · HTML · 스크린샷은 없다
- `default-host`: 서버 주소에 `http://localhost:8787` 이 채워져 있어, 같은 컴퓨터에 띄웠으면 토큰만 넣으면 된다. 다른 주소면 고쳐 쓴다
- `token-command`: 토큰 칸 오른쪽의 복사 버튼은 토큰을 보는 터미널 명령(`collect.ts` 의 `TOKEN_COMMAND`)을 복사하고, 서버를 켠 컴퓨터에서 실행한다는 것과 컨테이너 이름처럼 바꿔야 할 자리에 무엇을 넣는지 보여 준다
- `http-warning`: 내 컴퓨터(localhost · 127.0.0.1)가 아닌 http 주소면 "http 주소라 토큰과 원문이 암호화되지 않습니다" 경고. 연결한 뒤에도 같은 경고가 남는다
- `connect-bad-token`: 토큰이 틀리면 "토큰이 맞지 않습니다", 다른 서버면 "이 주소는 PINProof 서버가 아닙니다", 닿지 않으면 "서버에 닿지 않습니다…" 를 보이고 연결하지 않는다
- `connect`: 맞으면 창에 연결한 주소가 보이고 바닥 버튼이 [● 서버] 가 된다. 처음 연결이면 설치 id 를 만든다
- `token-copy`: 연결된 창의 [토큰 복사] 는 연결할 때 넣은 토큰을 복사한다. Archive 나 MCP 에 다시 넣을 때 쓰고, 값은 화면에 보이지 않는다
- `send-copy`: 연결한 뒤 프롬프트를 복사하거나 보내면 항목마다 사건 하나가 서버에 쌓인다. `via` 는 복사면 `copy`, 보내기면 보내는 곳(`background` · `terminal` · `desktop`). 사건의 `uid` 는 항목 md 의 `uid` 다. 반려 뒤 다시 넘기면 앞선 반려 유형 · 메모가 함께 간다
- `verdict`: 패널에서 승인 · 반려하면 결과와 반려 유형 · 메모가 서버로 가고, 서버가 같은 항목의 앞선 넘김에 붙인다. 처리 기록은 원인 요약과 적용한 규칙 말고 보내지 않는다
- `verdict-cause`: 처리 기록에 `- 원인 요약:` 이 있으면 판정과 함께 가고 MCP 의 `verdict.cause` 로 조회된다. 경로 · 주소 · 파일 이름이 들어 있으면 원인만 빼고 판정은 그대로 보낸다
- `verdict-rules`: 처리 기록의 `- 적용한 규칙:` 에 적힌 규칙 가운데 버전이 있는 것의 이름과 버전이 판정과 함께 가고 MCP 의 `verdict.rules` 로 조회된다. `- 규칙 결과:` 는 가지 않는다
- `verdict-undo`: 판정을 되돌리면 서버에서도 결과가 빠진다
- `outdated`: 서버가 판정 · 원인 · 적용한 규칙을 모르는 옛 버전이면 넘김만 보내고 판정은 쌓아 둔다. 창에 "서버를 새 버전으로 바꾸면 검수 결과를 보냅니다" 가 보인다
- `queue`: 서버가 꺼져 있거나 바쁘면 넘기기는 그대로 되고, 바닥 버튼에 보내지 못한 수가 붙고 점이 테두리만 굵은 경고 모양이 된다
- `retry`: 패널이 열려 있으면 1분마다, 창의 [다시 보내기] 를 누르면 바로 다시 보낸다
- `refused`: 서버가 형식이 틀렸다며 받지 않은 사건은 대기열에서 빼고 창에 "서버가 받지 않은 N건" 으로 남긴다
- `pause`: 창의 [넘김 · 검수 보내기] 를 끄면 그 뒤로 넘기거나 검수한 것은 보내지도 쌓지도 않는다
- `disconnect`: [연결 끊기] 는 주소 · 토큰과 보내지 못한 사건을 지우고 [서버 연결] 로 돌아간다. 보내지 못한 것이 있으면 확인 창을 띄운다. 설치 id 는 남는다

## How to get to it (user POV)

- 서버를 띄운다(`npm run server`, 처음이면 토큰이 로그에 나온다). 주소는 서버 컴퓨터의 `http://<주소>:8787`
- 패널 바닥 오른쪽의 [서버 연결] → 주소(같은 컴퓨터면 그대로) · 토큰 → [연결]
- 이후에는 평소처럼 [프롬프트] 복사나 보내기를 쓴다

## Driving it with verify-pinproof harness

Preconditions:

- 여정이 `apps/server` 를 임시 데이터 폴더 · 빈 포트로 띄우고, `token` 명령으로 토큰을 읽는다. 서버는 이 컴퓨터의 localhost 가 아닌 주소로 부른다(확장의 기본 호스트 권한 밖이라 서버의 CORS 로만 보내진다).
- `launch({ activeTab: true })` 로 설치용 빌드와 같은 권한으로 올린다.

- **연결.** `panel.locator('.server-btn')` 을 누르면 `getByRole('dialog', { name: 'PINProof 서버' })`. `getByLabel('서버 주소')` · `getByLabel('토큰')` 을 채우고 `getByRole('button', { name: '연결' })`.
- **보낸 것 확인.** 서버의 `POST /mcp` 로 `list_handoffs` 를 불러 `total` 과 `events` 를 본다(에이전트가 읽는 것과 같은 길).
- **쌓아 두기.** 서버 프로세스를 끄고 복사하면 `.server-count` 가 `1`, 다시 켜고 창의 [다시 보내기].
- **끄기 · 끊기.** 창의 `getByRole('button', { name: '넘김 · 검수 보내기' })` 의 `aria-pressed`, [연결 끊기] 뒤 버튼 이름이 [서버 연결].

## 대역과 범위 밖

- 프로젝트 폴더는 OPFS 대역이다. 넘기기 · 항목 md 는 실제와 같다.
- Chrome 사이드 패널 대신 팝업 창으로 연 패널이다. 패널을 닫았을 때는 다시 보내지 않고, 다음에 열 때 보낸다.
- 옛 서버(`outdated`)는 `collect.test.ts` 가 확인한다.
- 반려 뒤 다시 넘긴 사건의 반려 정보는 `collect.test.ts` 가 확인한다(여정은 처음 넘김만 본다).
