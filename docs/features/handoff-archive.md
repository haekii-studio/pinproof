# 넘기기, 검수, 보관

사용자는 카테고리 상자의 [프롬프트 (+n)] 복사 버튼으로 아직 넘기지 않은 대기 항목만 에이전트에게 넘기고, 넘긴 항목에는 넘김 표시가 남는다. 에이전트가 항목 md 의 `status` 를 `완료` 로 바꾸면 패널이 5초 주기로 이를 알아채 검수 대기에 보여 준다. 검수는 사이드 패널 안에서 한다. 번호를 고르면 담을 때 찍은 화면이 보이고, [페이지로 이동] 으로 앱 탭을 그 화면으로 옮겨 사용자가 직접 지금 모습과 견준다. 수정 후 화면은 찍지 않는다. 승인하면 보관함(`items/archive/`)으로 옮기고, 반려하면 이유와 함께 대기로 돌린다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 프롬프트 `itemsPrompt`(`packages/shared/src/markdown.ts`), 패널 검수 `apps/extension/entrypoints/sidepanel/useReview.ts` · `App.tsx` 의 `ReviewTicket`, 스타일 전후 비교 `apps/extension/lib/styleDiff.ts` · `hoverProps`(`apps/extension/lib/style.ts`), 판정 글 `apps/extension/lib/review.ts`, 파일 바꾸기 `changeItem` · `undoItemChange`(`apps/extension/lib/fs.ts`) |
| 값의 정본 | 처리 기록 제목 `RESULT_HEADING`(`packages/shared/src/markdown.ts`), 반려 유형 `REJECT_TYPES`(`apps/extension/lib/review.ts`) |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/review.mjs` · `review-style.mjs`, `apps/extension/tests/styleDiff.test.ts`, `apps/extension/tests/review.test.ts` · `storage.test.ts`, E2E `apps/extension/tests/e2e/run.mjs` 의 프롬프트 · 검수 구역 |

## Sub-features

- `handoff-category`: 카테고리째 복사는 넘기지 않은 대기 항목의 파일만 하나하나 적는다
- `handoff-sent`: 넘긴 항목의 md 에 `sent:` 시각이, 패널 줄에 넘김 표시가 생긴다
- `handoff-item`: 펼친 항목의 복사 아이콘 버튼은 그 항목만 적는다
- `review-waiting`: `status: 완료` 가 된 항목은 자동으로 보관되지 않고 검수 대기에 개수와 번호로 보인다
- `review-pick`: 검수 대기의 번호를 고르면 그 항목의 담을 때 화면(`assets/NNN.png`), 메모, 화면 경로, 수정 위치, 마지막 반려 뒤의 처리 기록이 패널에 보인다. 텍스트 항목은 담은 글자도 함께 보인다. 화면을 누르면 원래 크기로 본다
- `review-open`: [페이지로 이동] 은 앱 탭을 담은 주소로 옮기고(이미 그 주소면 새로 읽고) 그 요소로 스크롤해 반짝인다. 고친 코드가 다른 워크트리에 있으면(수정 위치) 그 서버로 옮기는 것은 사용자가 한다
- `review-style`: [페이지로 이동] 으로 연 화면에서 담은 요소의 크기 · 간격 · 스타일 · 부모 배치를 읽어, 담을 때와 달라진 값만 `padding 12px → 20px` 처럼 보인다. 같으면 그대로라고, 요소가 없으면 비교하지 않았다고, 화면 폭이 다르면 그 사실을 함께 보인다. 담을 때 마우스를 올린 상태여서 생긴 차이일 수 있으면 `hover?` 가 붙는다. 판정은 사용자가 하고 파일에는 쓰지 않는다
- `review-judge`: 승인은 `reviewed:` 시각을 남기고 md 와 담을 때 화면을 보관한다. 반려는 유형(기타는 메모 필수)을 골라 `### 반려` 를 처리 기록 끝에 남기고 `sent` 를 지워 대기로 돌린다. 보여 준 뒤 파일이 바뀌었으면 쓰지 않고 다시 읽는다. [#NNN 판정 되돌리기] 는 마지막 판정을 되돌린다
- `archive-restore`: 보관함의 [되돌리기]는 대기로 돌리고 처리 기록은 남긴다

## How to get to it (user POV)

- 카테고리 상자 머리의 [프롬프트 (+n)] · [프롬프트] 복사 버튼(접근 이름 `프롬프트 복사 (새 n)` · `프롬프트 다시 복사`)
- 항목을 펼친 뒤의 복사 아이콘 버튼(접근 이름 `프롬프트 복사`)
- 에이전트가 `/pinproof` 로 처리하며 md 를 고침(패널의 검수 대기에 나타남)
- 검수 대기의 번호표 · [페이지로 이동] · [반려] · [승인] · [#NNN 판정 되돌리기]
- 패널 아래 보관함 구역의 [되돌리기] · 삭제

## Driving it with verify-pinproof harness

Preconditions:

- `connect()` 뒤 지금 카테고리에 대기 항목이 하나 이상 있다(예: `capture-page.md` 의 담기 단계를 먼저 한다).

- **카테고리째 복사.** `const copy = h.panel.locator('.cat.current .cat-copy')`. `aria-label` 이 `프롬프트 복사 (새 1)` 이다. `await copy.click()` 뒤 `await h.clipboard()` 에 `` `.pinproof/items/001.md` `` 가 있다.
- **넘김 표시.** `await h.waitOpfs('.pinproof/items/001.md', (t) => /^sent: \d{4}-/m.test(t))` 가 돌아오고, `h.panel.locator('.cat.current .tag.sent')` 가 1개이며, 버튼의 `aria-label` 은 `프롬프트 다시 복사` 다.
- **항목 하나만.** 줄의 `.ev-head` 를 눌러 펼치고 `.ev-body` 안의 `getByRole('button', { name: '프롬프트 복사' })` 를 누른다. `h.clipboard()` 에 그 항목 파일만 있다.
- **에이전트 처리(대역).** md 를 읽어 `status: 대기` 를 `status: 완료` 로 바꾸고 끝에 `\n## 처리 기록\n- 원인: 에이전트가 처리\n` 를 붙여 `h.writeOpfs` 로 쓴다.
- **검수.** `node .claude/skills/verify-pinproof/scripts/journeys/review.mjs` 가 담기부터 패널의 담을 때 화면 · 수정 위치, [페이지로 이동] 의 이동 · 새로 읽기, 승인 · 되돌리기 · 반려(유형 · 메모 검사) · 파일이 바뀐 뒤의 승인 거절까지 확인한다. 패널 화면은 증거 폴더의 `*-review-*-panel.png` 에 남는다.
- **스타일 비교.** `review-style.mjs` 가 고친 화면 · 그대로인 화면 · 늦게 그려지는 요소 · hover · 없어진 요소 · 다른 화면 폭에서 `.review-diff` 의 글자를 본다.
- **되돌리기.** `const archive = h.panel.locator('.section.archive'); await archive.locator('.section-head').click(); await archive.locator('.ev').first().locator('.ev-head').click(); await archive.getByRole('button', { name: '되돌리기' }).click()`. `items/001.md` 가 다시 생기고 `status: 대기` 와 처리 기록이 함께 있다.

검수는 `journeys/review.mjs` 에 있다. 복사와 되돌리기는 헬퍼 여정이 없고, run.mjs 의 `// ---------- 프롬프트: … ----------` 와 `// ---------- 완료 → 검수 대기 → 승인 → 되돌리기 ----------` 구역에 있다.

## Gotchas

- 클립보드는 `clipboard()` 가로채기 대역이다. 실제로 다른 곳에 붙여 넣은 결과는 확인하지 못한다.
- 에이전트 처리는 `writeOpfs` 대역이다. 실제 `/pinproof` 처리 결과를 증명한 것으로 보고하지 않는다.
- 검수 대기는 5초 주기 확인이라 바로 나타나지 않는다. 고정 대기 대신 화면 요소를 8초 정도 기다린다.
- Chrome 은 화면을 1초에 두 번까지만 찍는다. 담기를 600ms 안에 이어서 하면 담을 때 스크린샷이 빠진다.
- 검수에서 지금 화면이 고친 코드인지(어느 워크트리의 서버인지)는 확인하지 않는다. 사용자가 수정 위치를 보고 판단한다.
- 스타일 비교는 md 의 `- 크기:` · `- 스타일:` · `- 부모 배치:` 줄이 있는 항목만 한다. 영역 · 붙여넣기와 0.4.0 까지 담은 항목은 아무것도 보이지 않는다. 다른 출처 스타일시트의 hover 규칙은 읽을 수 없어 `hover?` 가 붙지 않는다.
- 여러 요소를 담은 항목은 요소마다 비교해 `요소 2 padding` 처럼 번호를 붙이고, 일부만 없어졌으면 그 번호를 보인다.
- 간격은 담을 때와 같은 상대(같은 태그의 이웃 · 부모)까지 잰 변만 견준다. 이웃이 없어졌거나 늦게 그려지면 그 변은 보이지 않는다.
- 시험용 브라우저는 `@media (hover: hover)` 가 꺼져 있을 수 있어, hover 검사에는 그 조건을 쓰지 않는다.
- 보관함 삭제와 [정리]는 확인 창을 띄우고 md 와 스크린샷을 지운다. 되돌릴 수 없으므로 검사 순서의 마지막에 둔다.
