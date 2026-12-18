# 넘기기, 검수, 보관

사용자는 카테고리 상자의 [프롬프트 (+n)] 복사 버튼으로 아직 넘기지 않은 대기 항목만 에이전트에게 넘기고, 넘긴 항목에는 넘김 표시가 남는다. 에이전트가 항목 md 의 `status` 를 `완료` 로 바꾸면 패널이 5초 주기로 이를 알아채 검수 대기에 보여 준다. 사용자가 [검수 시작]을 누르면 담은 자리를 다시 찍고 검수 탭(`review.html`)을 연다. 승인하면 보관함(`items/archive/`)으로 옮기고, 반려하면 이유와 함께 대기로 돌린다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 프롬프트 `itemsPrompt`(`packages/shared/src/markdown.ts`), 검수 촬영 `apps/extension/entrypoints/sidepanel/useReviewRun.ts`, 검수 탭 `apps/extension/entrypoints/review/`, 비교 `apps/extension/lib/review.ts` · `apps/extension/lib/compare.ts` |
| 값의 정본 | 처리 기록 제목 `RESULT_HEADING`(`packages/shared/src/markdown.ts`), 비교 허용 오차 `apps/extension/lib/compare.ts` 위쪽 상수 |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/review.mjs` · `review-stale.mjs` · `review-worktree.mjs`, `apps/extension/tests/review.test.ts`, E2E `apps/extension/tests/e2e/run.mjs` 의 프롬프트 · 검수 구역 |

## Sub-features

- `handoff-category`: 카테고리째 복사는 넘기지 않은 대기 항목의 파일만 하나하나 적는다
- `handoff-sent`: 넘긴 항목의 md 에 `sent:` 시각이, 패널 줄에 넘김 표시가 생긴다
- `handoff-item`: 펼친 항목의 복사 아이콘 버튼은 그 항목만 적는다
- `review-waiting`: `status: 완료` 가 된 항목은 자동으로 보관되지 않고 검수 대기에 개수와 번호로 보인다
- `review-run`: [검수 시작]은 같은 자리를 다시 찍어 `assets/NNN-after.png` 로 저장하고 앱 탭을 원래 주소로 되돌린다. 찍을 수 없는 항목은 이유와 함께 "직접 확인"이 된다
- `review-worktree`: 러너가 연결돼 있으면 [검수 시작]은 고친 코드가 있는 워크트리에서 켜진 개발 서버의 주소로 바꿔 찍는다. 확인 창에 `주소 · 수정 위치: #번호` 를 묶어 적고, 서버가 꺼진 워크트리의 항목은 `서버 없음` 으로 적은 뒤 찍지 않고 직접 확인으로 둔다. 다른 주소로 넘어가면 패널이 그 주소와 함께 툴바 아이콘을 눌러 달라고 기다린다(설치용 빌드). 기다리는 동안 [주소가 바뀌어도 바로 찍기] 로 `<all_urls>` 를 받으면 그 뒤로는 기다리지 않는다 검수 탭은 수정 후 화면 머리에 찍은 주소를, 항목 줄에 수정 위치를 보이고, 결과 묶음 안에서 같은 수정 위치끼리 모은다
- `review-place`: 러너가 없을 때, 처리 기록의 마지막 `- 수정 위치: <브랜치> · <커밋> · <작업 폴더>` 가 연결한 폴더에 꺼내 둔 브랜치(`.git/HEAD`)와 다르거나 작업 폴더가 `메인 워크트리` 가 아니면, [검수 시작]의 확인 창 맨 위에 그 항목과 자리를 적는다. 수정 위치가 없거나 연결한 폴더가 워크트리라 `.git` 을 읽을 수 없으면 폴더 값만 본다
- `review-stale`: 이번에 찍은 항목이 하나도 바뀌지 않았으면(직접 확인 제외) 검수 탭을 열지 않고 "모두 수정 전과 같습니다" 를 알린다. 고친 코드를 띄운 뒤 [화면 다시 찍기] 로 다시 찍는다
- `review-compare`: 검수 탭은 변화 없음, 직접 확인, 바뀜 순서로 전후 화면과 처리 기록을 보여 준다. Space 를 누르는 동안 수정 전 화면이 보인다
- `review-judge`: 승인은 `reviewed:` 시각을 남기고 md 와 전후 화면을 보관한다. 반려는 `### 반려` 를 처리 기록 끝에 남기고 `sent` 를 지워 대기로 돌린다. Z 는 마지막 판정을 되돌린다
- `archive-restore`: 보관함의 [되돌리기]는 대기로 돌리고 처리 기록은 남긴다

## How to get to it (user POV)

- 카테고리 상자 머리의 [프롬프트 (+n)] · [프롬프트] 복사 버튼(접근 이름 `프롬프트 복사 (새 n)` · `프롬프트 다시 복사`)
- 항목을 펼친 뒤의 복사 아이콘 버튼(접근 이름 `프롬프트 복사`)
- 에이전트가 `/pinproof` 로 처리하며 md 를 고침(패널의 검수 대기에 나타남)
- 검수 대기의 [검수 시작] · [남은 N건 찍기] · [찍은 화면으로 검수하기], 검수 탭의 승인 · 반려 · 되돌리기
- 패널 아래 보관함 구역의 [되돌리기] · 삭제

## Driving it with verify-pinproof harness

Preconditions:

- `connect()` 뒤 지금 카테고리에 대기 항목이 하나 이상 있다(예: `capture-page.md` 의 담기 단계를 먼저 한다).

- **카테고리째 복사.** `const copy = h.panel.locator('.cat.current .cat-copy')`. `aria-label` 이 `프롬프트 복사 (새 1)` 이다. `await copy.click()` 뒤 `await h.clipboard()` 에 `` `.pinproof/items/001.md` `` 가 있다.
- **넘김 표시.** `await h.waitOpfs('.pinproof/items/001.md', (t) => /^sent: \d{4}-/m.test(t))` 가 돌아오고, `h.panel.locator('.cat.current .tag.sent')` 가 1개이며, 버튼의 `aria-label` 은 `프롬프트 다시 복사` 다.
- **항목 하나만.** 줄의 `.ev-head` 를 눌러 펼치고 `.ev-body` 안의 `getByRole('button', { name: '프롬프트 복사' })` 를 누른다. `h.clipboard()` 에 그 항목 파일만 있다.
- **에이전트 처리(대역).** md 를 읽어 `status: 대기` 를 `status: 완료` 로 바꾸고 끝에 `\n## 처리 기록\n- 원인: 에이전트가 처리\n` 를 붙여 `h.writeOpfs` 로 쓴다.
- **검수.** `node .claude/skills/verify-pinproof/scripts/journeys/review.mjs` 가 담기부터 촬영, 전후 비교, 승인 · 반려 · 되돌리기 · 모두 승인까지 한 번에 확인한다. 검수 탭 화면은 증거 폴더의 `review-*.png` 에 남는다.
- **워크트리 서버에서 찍기.** `node .claude/skills/verify-pinproof/scripts/journeys/review-worktree.mjs` 가 실제 git 저장소에 워크트리 둘(`fix/card` 서버 켬, `fix/none` 서버 없음)을 만들고 메인 · `fix/card` 에서 각자 서버를 켠 뒤, 설치용 빌드 권한(`activeTab`)으로 확인 창 · 아이콘 대기 · 아이콘을 누르면 이어 찍기 · `fix/card` 서버 주소의 촬영 결과(`at`) · 서버 없는 항목의 이유 · 검수 탭의 주소와 수정 위치를 확인한다. 찍는 중 아이콘은 CDP `Extensions.triggerAction` 으로 누른다. `--all-urls` 를 붙이면 `<all_urls>` 가 있는 빌드로 아이콘 없이 바로 찍는지 본다(Chrome 의 권한 허락 창은 자동화로 누를 수 없어, 버튼이 보이는 것까지만 확인한다).
- **수정 전 코드 찍기.** `node .claude/skills/verify-pinproof/scripts/journeys/review-stale.mjs` 가 OPFS 에 `.git/HEAD`(main)를 두고 처리 기록에 다른 워크트리의 수정 위치를 적은 뒤, 확인 창의 자리 안내 · 모두 그대로일 때의 알림과 검수 탭을 열지 않음 · 고친 앱으로 [화면 다시 찍기] 하면 검수 탭이 열림을 확인한다.
- **되돌리기.** `const archive = h.panel.locator('.section.archive'); await archive.locator('.section-head').click(); await archive.locator('.ev').first().locator('.ev-head').click(); await archive.getByRole('button', { name: '되돌리기' }).click()`. `items/001.md` 가 다시 생기고 `status: 대기` 와 처리 기록이 함께 있다.

검수는 `journeys/review.mjs` 에 있다. 복사와 되돌리기는 헬퍼 여정이 없고, run.mjs 의 `// ---------- 프롬프트: … ----------` 와 `// ---------- 완료 → 검수 대기 → 승인 → 되돌리기 ----------` 구역에 있다.

## Gotchas

- 클립보드는 `clipboard()` 가로채기 대역이다. 실제로 다른 곳에 붙여 넣은 결과는 확인하지 못한다.
- 에이전트 처리는 `writeOpfs` 대역이다. 실제 `/pinproof` 처리 결과를 증명한 것으로 보고하지 않는다.
- 검수 대기는 5초 주기 확인이라 바로 나타나지 않는다. 고정 대기 대신 화면 요소를 8초 정도 기다린다.
- E2E 빌드는 `<all_urls>` 권한이 있어 `activeTab` 이 없어 촬영이 막히는 경우를 확인하지 못한다. `journeys/permission.mjs` 로 확인한다.
- Chrome 은 화면을 1초에 두 번까지만 찍는다. 담기를 600ms 안에 이어서 하면 수정 전 스크린샷이 빠진다.
- 보관함 삭제와 [정리]는 확인 창을 띄우고 md 와 스크린샷을 지운다. 되돌릴 수 없으므로 검사 순서의 마지막에 둔다.
