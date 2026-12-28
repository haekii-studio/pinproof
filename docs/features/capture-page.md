# 요소 · 텍스트 · 영역 담기

사용자가 페이지 툴바에서 모드를 고르고 요소를 클릭하거나, 글자를 드래그하거나, 사각형을 그리면 그 자리에 팝오버가 뜬다. 한 줄 메모를 쓰고 Enter 를 누르면 지금 카테고리에 번호 붙은 항목으로 담기고, 요소 위에 그 번호 마커가 꽂힌다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/extension/entrypoints/picker.content/`(툴바 · 팝오버 · 마커), `apps/extension/lib/dom.ts`, `apps/extension/lib/style.ts`(적용된 스타일), `apps/extension/lib/gaps.ts` · `entrypoints/picker.content/gapLines.ts`(간격 재기), `apps/extension/entrypoints/picker.content/freezer.ts`(화면 멈추기), `apps/extension/entrypoints/picker.content/outlines.ts` · `apps/extension/lib/badges.ts`(여러 요소의 테두리 · 번호), `apps/extension/lib/adapters/react.ts`, `apps/extension/lib/sourcemap.ts` |
| 값의 정본 | 담기 단축키 `apps/extension/entrypoints/picker.content/index.ts`, 담는 스타일 속성 `apps/extension/lib/style.ts`, 항목 md 형식 `packages/shared/src/markdown.ts` |
| 검증 | E2E `apps/extension/tests/e2e/run.mjs` 의 요소 · 텍스트 · 영역 구역, `apps/extension/tests/dom.test.ts`, `apps/extension/tests/style.test.ts`, `apps/extension/tests/gaps.test.ts`, `apps/extension/tests/chordTaps.test.ts`, `apps/extension/tests/sourcemap.test.ts`, 스타일 `.claude/skills/verify-pinproof/scripts/journeys/capture-style.mjs`, 간격 `.claude/skills/verify-pinproof/scripts/journeys/measure-gap.mjs`, 멈추기 `.claude/skills/verify-pinproof/scripts/journeys/freeze.mjs`, 여러 요소 `.claude/skills/verify-pinproof/scripts/journeys/multi-pick.mjs` · `apps/extension/tests/badges.test.ts` |

## Sub-features

- `capture-element`: [요소] 모드에서 클릭하면 팝오버가 뜨고, Enter 로 담긴다
- `capture-keyboard`: 요소 모드에서 `↑` 부모, `↓` 자식으로 옮겨 고른다
- `capture-multi`: 요소 모드에서 `Shift` 를 누른 채 클릭(또는 `Enter`)하면 요소를 더하고, 같은 요소를 다시 누르면 뺀다. `Shift` 를 떼면 팝오버 하나가 뜨고 고른 요소가 모두 항목 하나로 담긴다. 고른 순서의 번호가 화면 · 스크린샷 · md(`### 요소 2`)에서 같아 메모에 `2번을 1번처럼` 이라고 쓸 수 있다. 하나만 고르면 그냥 클릭한 것과 같고, 고르는 중 `Esc` 는 고른 것만 비운다
- `capture-text`: [텍스트] 모드에서 글자를 드래그해 담는다. 페이지가 `user-select: none` 이나 `selectstart` · `mousedown` 의 `preventDefault` 로 선택을 막아 두어도 모드 동안에는 긁히고, 모드를 끄면 원래 막기가 돌아온다
- `capture-region`: [영역] 모드에서 사각형을 그려 담는다
- `capture-style`: 요소 · 텍스트로 담으면 md 에 대상의 크기 · 스타일과 부모의 배치 값이 남는다. 기본값과 같은 값은 빠지고, 영역 · 붙여넣기에는 없다. PINProof 서버로는 보내지 않는다
- `capture-gap`: [요소] 모드에서 가리킨 요소의 네 변에서 가장 가까운 이웃(없으면 부모 안쪽)까지 선과 px 가 보인다. 담으면 md 의 `- 간격:` 에 남고, 팝오버의 간격 버튼을 누르면 메모에 `오른쪽 간격 16px 기대: ` 가 들어가 기대값만 이어 쓴다. 붙어 있는 변(0px)은 md 에만 적는다
- `capture-freeze`: 툴바 오른쪽 끝의 버튼이나 `Ctrl+Alt` 두 번(또는 `Alt+Shift+F`)으로 CSS 애니메이션 · transition · Web Animations · 영상을 그 자리에 멈추고, 다시 누르면 멈춘 것만 이어 재생한다. 모드 종료 · 패널 닫기 · 주소 바뀜에도 풀리고, 모드를 바꾸는 동안은 유지된다
- `capture-marker`: 담은 요소 위에 번호 마커가 보이고, 쿼리만 바뀐 화면에서는 숨는다
- `capture-delete`: 패널 줄의 ✕ 로 항목과 md 를 지운다(확인 창)

## How to get to it (user POV)

- 페이지 툴바의 [요소] · [텍스트] · [영역] 버튼
- 페이지에서 `Alt+Shift+E` · `Alt+Shift+T` · `Alt+Shift+R`, 모드 끝내기는 `Esc`
- 모드 중 안내 띠의 모드 이름을 눌러 연 메뉴에서 다른 모드로 바꾸기
- 패널 항목 줄 오른쪽의 ✕(삭제)

## Driving it with verify-pinproof harness

Preconditions:

- `connect()` 로 폴더가 연결되어 있고 `/dashboard` 에 있다(launch 의 기본 시작 경로).

- **요소 담기.** `await h.toolbar.element.click(); await h.app.hover('#help'); await h.app.click('#help'); await h.confirmPopover('메모')`. `h.rows()` 가 1개가 되고, `await h.pins()` 가 `['1']` 이다. 팝오버는 실제 마우스 클릭이어야 뜬다.
- **키보드로 고르기.** `await h.app.hover('[data-testid="summary-total"]'); await h.app.keyboard.press('ArrowUp'); await h.app.keyboard.press('ArrowDown'); await h.app.keyboard.press('Enter')`. 팝오버 머리(`h.popover.locator('.p-name')`)에 `<strong>` 이 보인다. `confirmPopover('총합이 다름')` 뒤 패널의 `.ev.fresh` 줄에 `.target-name` 이 `<strong>`, `.target-sel` 이 `[data-testid="summary-total"]`, `.memo` 가 메모다.
- **텍스트 담기.** `await h.toolbar.text.click()` 뒤 글자를 드래그한다. run.mjs 는 `#help` 의 앞 20자에 Range 를 걸고 `mouseup` 을 보내는 대역으로 조작한다(`// ---------- 텍스트 ----------`). `confirmPopover()` 뒤 줄이 하나 늘고, `Esc` 로 모드를 끝낸다.
- **선택이 막힌 글자.** fixture 의 `#locked-css`(CSS 로 막음) · `#locked-js`(스크립트로 막음) 위를 `h.app.mouse` 로 실제로 끈다. 모드 밖에서는 `getSelection().toString()` 이 비고, 텍스트 모드에서는 팝오버 머리(`.p-name .q`)에 그 글자가 보인다. 모드를 끄면 다시 비고 `document.adoptedStyleSheets` 가 원래 개수로 돌아온다(`// ---------- 선택이 막힌 글자 ----------`).
- **영역 담기.** `await h.toolbar.region.click(); await h.app.mouse.move(20, 60); await h.app.mouse.down(); await h.app.mouse.move(400, 200, { steps: 5 }); await h.app.mouse.up(); await h.confirmPopover()`. 줄이 하나 는다.
- **스타일.** `capture-style.mjs` 가 fixture 의 요약 카드와 도움말을 담아 md 의 `- 크기:` · `- 스타일:` · `- 부모 배치:` 를 페이지의 `getComputedStyle` · CSS 와 맞춰 보고, 메모를 고쳐 다시 써도 남는지 본다.
- **간격.** `measure-gap.mjs` 가 간격을 아는 요소를 가리켜 `.gap` 의 숫자를, 담아서 md 의 `- 간격:` 을 본다.
- **화면 멈추기.** `freeze.mjs` 가 움직이는 요소 · 영상을 멈춰 자리가 그대로인지, 멈춘 채 담기는지, 풀면 그 자리에서 이어지는지 본다.
- **여러 요소.** `multi-pick.mjs` 가 고르기 · 빼기 · 키보드 · 화면 밖 요소와 담은 md, 다시 고르기, [페이지 이동], 검수 비교를 본다.
- **마커 숨김.** `await h.app.evaluate(() => history.pushState(null, '', '/dashboard?tab=other'))` 뒤 `await h.pins()` 가 빈 배열이고, `/dashboard` 로 돌아오면 다시 보인다.
- **삭제.** `await h.panel.locator('.ev.fresh .ev-del').click()`. `h.dialogs.messages` 에 확인 문구가 하나 생기고, 줄이 하나 줄며, 그 번호의 md 를 `readOpfs` 하면 `null` 이다.
- **저장 확인.** 담은 번호의 md 를 `waitOpfs` 로 읽어 메모가 들어 있는지 본다. frontmatter 에 `note:` 줄이 있다.

스타일 · 간격 · 화면 멈추기 · 여러 요소 말고는 아직 헬퍼 여정이 없다. 나머지 조작은 run.mjs 의 `// ---------- 요소 ----------` · `텍스트` · `영역` 구역에서 통과한 것이다.

## Gotchas

- 담으려면 폴더가 연결되어 있어야 한다. 연결 전에는 팝오버에서 담기지 않는다.
- 담은 뒤에도 모드는 계속된다. 다른 툴바 버튼을 누르기 전에 `Esc` 로 끝낸다.
- 스타일은 마우스를 올린 채 읽으므로 hover 스타일이 있으면 그 값이 남는다.
- 간격은 화면에서 잰 거리라 margin · padding · gap · 정렬이 합쳐진 값이다. 부모와 크기가 같은 요소는 모두 0 이므로 `↑` 로 부모를 골라 잰다. 겹친 이웃은 세지 않는다.
- `Ctrl+Alt` 두 번은 둘이 함께 짧게 눌린 것만 센다. `Alt` 하나만 누르는 것은 요소 모드의 페이지 조작이고, 사이에 클릭이나 다른 키가 끼면 다시 센다.
- 화면 멈추기는 재생 속도(`playbackRate`)를 0 으로 둔다. `pause()` 를 쓰면 그 뒤로 페이지의 `animation-play-state` 가 듣지 않는다. canvas · `requestAnimationFrame` · 타이머로 그리는 움직임, GIF, 다른 출처 iframe, 닫힌 Shadow DOM 은 멈추지 않는다.
- 같은 요소를 다시 고르면 새로 담지 않고 그 마커의 편집 팝오버가 열린다. 새 항목을 기대하는 검사는 다른 요소를 고른다.
- 여러 요소를 담으면 마커는 첫 요소의 오른쪽 위에 하나만 선다. 고른 순서가 달라도 같은 요소들이면 담은 항목의 편집이 열리고, 하나라도 다르면 새 항목이다. 그 가운데 한 요소만 다시 골라도 새 항목이다.
- 여러 요소의 스크린샷은 `Shift` 를 뗄 때 보이는 화면 한 장이다. 화면 밖(스크롤 상자에 가려진 것 포함) 요소는 md 의 `- 스크린샷에 없는 요소:` 에 번호로 적힌다.
- 마커는 담은 화면과 주소가 같을 때만 보인다. 쿼리만 바뀌어도 숨으므로, 마커 검사 전에 주소를 확인한다.
- 선택 막기를 푸는 스타일은 `document.adoptedStyleSheets` 로 붙인다(`<style>` 태그와 달리 페이지 CSP 에 막히지 않음). canvas · 다른 출처 iframe · 이미지로 된 글자는 범위 밖이라 요소 · 영역 담기로 대신한다.
- 텍스트 담기의 run.mjs 조작은 합성 이벤트라 실제 드래그와 다를 수 있다. 실제 드래그로 보려면 `h.app.mouse` 로 글자 위를 끌어 본다.
