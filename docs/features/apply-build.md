# 업데이트

Chrome 이 읽는 폴더에 새 빌드가 생기거나 연결한 프로젝트의 처리 절차(`.pinproof/WORKFLOW.md`)가 옛 버전이면 패널 맨 아래의 버전 옆에 [업데이트] 가 나타난다. 누르면 둘 가운데 옛 버전인 것이 모두 바뀐다. 새 빌드가 있으면 확장프로그램이 그 빌드로 다시 켜지고 열어 둔 개발 화면 탭이 새로고침되며, 패널을 다시 열어 폴더가 이어지면 처리 절차까지 마저 바뀐다. `chrome://extensions` 에 가지 않아도 된다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/extension/entrypoints/sidepanel/useBuildUpdate.ts`(버튼 · 막는 조건), `apps/extension/lib/build.ts`(새 빌드 알아보기), `apps/extension/wxt.config.ts`(빌드 값 넣기), `apps/extension/entrypoints/background.ts`(탭 새로고침), `apps/extension/entrypoints/sidepanel/usePinProof.ts`(`replaceWorkflow` · `finishUpdate`, 처리 절차 바꾸기) |
| 값의 정본 | 파일 이름과 저장 키는 `apps/extension/lib/build.ts` 위쪽 상수, 확인 주기는 `useBuildUpdate.ts` 의 `CHECK_MS`, 써 준 그대로인지 가리는 해시는 `apps/extension/lib/templates.ts` 의 `SHIPPED_HASHES` |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/apply-build.mjs`, `apps/extension/tests/build.test.ts`, `apps/extension/tests/workflow.test.ts` |

## Sub-features

- `apply-ready`: 폴더의 빌드가 실행 중인 빌드와 다르면 버튼이 뜬다. 커밋이 같아도 다시 빌드했으면 뜨고, 빌드한 뒤에 패널을 열어도 뜬다
- `apply-building`: 빌드하는 중에는 뜨지 않고, 떠 있던 버튼을 눌러도 다시 켜지 않는다
- `apply-blocked`: 저장이 끝나지 않은 항목이나 작성 중인 메모(페이지 팝오버 · 반려 메모)가 있으면 이유만 보여주고 다시 켜지 않는다
- `apply-reload`: 누르면 패널이 닫히고 개발 화면 탭이 새로고침된다. 폴더 연결과 항목은 남는다
- `update-workflow`: 처리 절차만 옛 버전이면 패널을 닫지 않고 바로 바꾼다. 확장프로그램이 써 준 그대로면 묻지 않고, 직접 고친 내용이 있을 수 있으면 확인 창을 띄운다. 취소하면 그대로 두고 버튼이 남는다
- `update-both`: 새 빌드를 적용한 뒤, 누른 화면의 폴더가 이어지면(필요하면 [폴더 다시 연결] 뒤) 더 누르지 않아도 처리 절차까지 바뀐다. 다른 프로젝트의 처리 절차는 그 프로젝트의 패널에서 [업데이트] 를 누른다

## How to get to it (user POV)

- 새로 빌드하거나 zip 을 덮어쓴 뒤 패널 맨 아래를 본다. 연결 전 화면과 개발 주소가 아닌 탭의 화면에도 있다
- 적용한 뒤에는 툴바의 확장 아이콘으로 패널을 다시 연다

## Driving it with verify-pinproof harness

Preconditions:

- `enableDevMode()` 를 먼저 부른다. 개발자 모드가 꺼진 프로필에서는 다시 켜진 확장을 Chrome 이 막는다.

- **새 빌드.** `h.rebuild()` 뒤 `getByRole('button', { name: '업데이트', exact: true })` 이 확인 주기 안에 보인다.
- **빌드하는 중.** `h.rebuild({ finish: false })` 는 `build.json` 을 지운다. 버튼이 사라지고 눌러도 앱 탭이 그대로다.
- **막는 경우.** 팝오버에 글자를 쓰거나 md 쓰기를 실패시킨 뒤 누르면 `.version-blocked` 에 이유가 보인다.
- **적용.** 누른 뒤 앱 페이지에 심어 둔 `window` 값이 사라지면 새로고침된 것이다. 패널을 다시 열어 항목 줄과 담기를 확인한다.
- **처리 절차.** `apps/extension/tests/fixtures/workflow-v5.md` 를 `h.writeOpfs('.pinproof/WORKFLOW.md', …)` 로 써서 옛 버전으로 만든다. 끝에 한 줄을 더하면 고친 파일이 되어 확인 창이 뜬다(`h.dialogs`).
- **실제 사이드 패널.** `h.pressIcon({ inPanel })` 안에서 버튼을 누르고 `isOpen()` 이 거짓이 되는지 본다.

## Gotchas

- 압축해제 확장의 패널은 열 때마다 폴더의 파일을 읽어 다시 켜기 전에도 새 화면일 수 있다. 실행 중인 빌드는 서비스 워커에 묻는다.
- 팝업 창으로 연 패널은 다시 켤 때 닫히지 않고 새 탭 화면이 된다. `isClosed()` 만 보면 틀린다.
- `pressIcon()` 은 끝에 앱 탭을 새로고침한다. 새로고침됐는지는 `inPanel` 안에서 확인한다.
- `getByRole` 이나 `locator('button')` 은 페이지 툴바의 버튼도 찾는다. 앱 요소는 id 로 고른다.
