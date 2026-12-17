# 저장하는 동안의 패널

사용자가 메모를 고치거나 항목을 옮기면 저장이 끝날 때까지 관련 버튼만 꺼지고 스피너가 돈다. 정상으로 저장되면 다른 화면은 움직이지 않는다. 저장에 실패했거나 저장이 끝나기 전에 패널을 닫은 자료만 패널 위쪽 [저장 대기] 상자에 남고, 거기서 다시 저장한다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/extension/entrypoints/sidepanel/useActiveSaves.ts`, `apps/extension/entrypoints/sidepanel/usePinProof.ts`(저장 · 저장 대기), `apps/extension/lib/db.ts` |
| 값의 정본 | 브라우저 저장소 이름과 버전 `apps/extension/lib/db.ts` 위쪽 상수 |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/saving.mjs`, `apps/extension/tests/activeSaves.test.ts` |

## Sub-features

- `saving-buttons`: 저장 중인 항목의 [프롬프트 복사] · 카테고리 칩 · ✕ 와, 그 항목이 들었거나 옮겨 갈 카테고리의 [프롬프트 복사]가 꺼지고 스피너가 돈다
- `saving-typing`: 저장 중에도 메모를 이어서 쓸 수 있고 입력 위치가 바뀌지 않는다
- `saving-no-box`: 저장에 성공하면 저장 대기 상자가 한 번도 나타나지 않는다
- `saving-failed`: 실패하면 상자에 이유와 [저장 다시 시도]가 보이고 스피너는 사라진다
- `saving-reopen`: 저장이 끝나기 전에 패널을 닫으면 다시 열었을 때 상자에 남아 있다

## How to get to it (user POV)

- 항목을 펼쳐 메모 칸을 고치거나 버튼 줄의 카테고리 칩에서 다른 카테고리를 고른다
- 앱 페이지의 마커를 눌러 편집 팝오버에서 메모를 고친다

## Driving it with verify-pinproof harness

Preconditions:

- `connect()` 뒤 카테고리 두 개에 항목이 나뉘어 있다.

- **꺼짐과 스피너.** `.ev-note` 에 글자를 치면 바로 그 줄의 버튼과 그 카테고리의 `.cat-copy` 가 `disabled` 와 `aria-busy="true"` 가 된다. 스피너는 `::after` 이고 0.3초쯤 뒤에 다 보인다.
- **느린 저장(대역).** 패널에서 `FileSystemFileHandle.prototype.createWritable` 을 감싸 항목 md 쓰기를 붙잡는다.
- **상자가 나타나지 않음.** 조작 전에 `MutationObserver` 를 심어 `.pending-saves` 가 추가된 횟수를 센다.
- **실패.** 같은 자리에서 오류를 던지면 `.pending-save [role="alert"]` 에 이유가 보인다. 대역을 풀고 [저장 다시 시도]를 누르면 상자가 사라진다.
- **닫았다 열기.** 글자를 친 뒤 600ms 안에 `h.panel.reload()` 하면 `.pending-save` 에 그 메모가 있다.

## Gotchas

- 저장은 보통 0.1초 안에 끝난다. 쓰기를 붙잡지 않으면 스피너를 보기 어렵다.
- 상자가 잠깐 나타났다 사라지는 것은 스크린샷으로 놓친다. 횟수를 센다.
- `h.panel.reload()` 뒤에는 대역과 관찰자, 하네스의 클립보드 가로채기가 모두 사라진다.
- 메모 칸은 `fill` 이 아니라 키보드로 쳐야 입력 위치를 확인할 수 있다.
- [프롬프트 복사]가 남기는 넘긴 시각 저장은 버튼을 끄지 않는다.
