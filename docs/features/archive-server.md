# PINProof Archive 의 로컬과 DB

PINProof Archive 는 연결한 프로젝트 폴더의 항목(로컬)과 연결한 PINProof 서버에 쌓인 넘김(DB)을 한 목록에서 보여 준다. 둘 다 선택이고 하나만 연결해도 쓸 수 있다. 서버에서는 읽기만 하고, 기본은 미연결이다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | `apps/web/src/entities/handoff/api/pinproof-server.ts`(서버 읽기), `apps/web/src/entities/handoff/model/archive-entry.ts`(로컬과 합치기), `apps/web/src/entities/handoff/model/use-server-handoffs.ts`(연결), `apps/web/src/features/server-connect/ui/ServerDialog.tsx`(연결 창), `apps/web/src/features/archive-explorer`(거르기 · 목록 · 상세) |
| 값의 정본 | 넘김 하나의 형식: `apps/server/src/mcp.mjs` 의 `toEvent`. 읽기를 허용하는 출처: `apps/server/src/server.mjs` 의 `DEFAULT_WEB_ORIGINS` 와 환경 변수 `PINPROOF_WEB_ORIGINS`. 서버 주소 규칙: `packages/shared/src/server-address.ts`. 거르기 조건: `apps/web/src/features/archive-explorer/model/filter-items.ts` |
| 검증 | `apps/web/src/entities/handoff/model/archive-entry.test.ts`(합치기), `apps/web/src/entities/handoff/api/pinproof-server.test.ts`(나눠 읽기 · 오류), `apps/web/src/features/archive-explorer/model/filter-items.test.ts`(출처 · 규칙으로 거르기), `apps/web/src/features/archive-analytics/model/rule-versions.test.ts`(규칙의 버전마다 세기), `apps/server/test/server.test.mjs`(CORS) |

## 연결

- 서버 주소로 연 Archive 는 [서버 연결] 에 토큰만 넣는다. 그 서버만 읽는다.
- 따로 띄운 Archive(`npm run dev:web`)는 주소와 토큰을 넣는다. 확장프로그램에 넣는 것과 같다.
- 한 번 읽어 본 뒤에만 저장한다. 주소와 토큰은 그 브라우저의 `localStorage` 에 남아 다시 열어도 이어지고, [연결 해제] 를 누르면 지운다.
- 실패하면 이유를 가려 알린다: 토큰이 다름, 닿지 않음, 서버가 이 출처를 허용하지 않음, PINProof 서버가 아님, 요청 제한.
- 화면이 보이는 동안 `use-server-handoffs.ts` 의 `REFRESH_MS` 마다 다시 읽는다.
- 연결한 뒤에 서버가 꺼지면 위에 알리고 로컬 항목은 그대로 보인다.

## 합치는 규칙

- 항목 md 의 `uid` 와 넘김의 `uid` 가 같으면 한 줄이다. 메모 · 상태 · 프로젝트는 로컬 값을 쓰고, 상세의 "넘김 이력" 에 넘길 때마다의 메모 · 방법 · 앞선 반려를 오래된 것부터 보인다. 검수한 넘김에는 승인 · 반려, 원인 요약, 적용한 규칙이 붙는다. 규칙을 쓰지 않았으면 `없음` 이고, 기록이 없으면 그 줄이 없다.
- 서버에만 있는 항목은 마지막으로 넘긴 메모를 보이고, 보관 · 삭제 · 프롬프트 복사는 없다. 프로젝트와 상태는 서버가 모르므로 비워 두고, 모든 프로젝트에서만 나온다. 대기 · 보관 수에도 넣지 않는다.
- `uid` 가 없는 옛 항목은 잇지 않는다.

## 로컬 항목

- 상태는 셋이다. 에이전트가 끝낸(`status: 완료`) 항목은 승인하기 전까지 `검수 대기` 로 보이고 대기 수에 넣지 않는다.
- 여러 요소를 담은 항목은 상세에 `요소 2` 부터 소스 참조와 셀렉터가 함께 보인다.
- 이미 연결한 폴더를 다시 고르면 새 프로젝트를 만들지 않고 알린다.

## 적용한 규칙

- 대시보드의 "적용한 규칙" 표는 규칙의 버전마다 처리 · 승인 · 반려 수와 쓴 기간을 보인다. 반려 뒤 다시 처리한 것은 따로 센다. 기록이 없으면 표가 없다.
- 로컬 항목은 처리 기록에서, 서버에만 있는 항목은 판정에서 읽는다. 양쪽에 있는 항목을 두 번 세지 않는다. 그래서 서버를 연결하지 않아도 표와 거르기가 된다.
- 버전을 누르면 그 버전을 쓴 항목만 목록에 나온다. 목록의 [적용한 규칙] 에서 모든 버전이나 `규칙 없음` 으로도 거른다.
- 규칙 파일의 버전 표시와 이력은 [규칙의 생명 주기](../architecture/rule-lifecycle.md)에 있다.

## 거르기

목록 위의 [전체 · 로컬 · DB] 로 고르고, 검색 · 카테고리 · 유형 · 상태 · 프로젝트와 함께 쓴다. 양쪽에 있는 항목은 로컬로도 DB 로도 나온다. 줄 오른쪽에 있는 곳(로컬 · DB)이 보인다. 연결하지 않은 곳을 고르면 그 자리에서 연결할 수 있다.
