# 항목 하나의 순환

PinProof 의 항목 하나는 담기 → 넘기기 → 처리 → 검수 → 판정을 돌고, 승인되면 보관함에 쌓이고 반려되면 사유를 안고 넘기기로 돌아갑니다. 이 문서는 그 전체 길을 한 장으로 보여 주고, 단계마다 누가 무엇을 하며 항목 파일(`.pinproof/items/NNN.md`)에서 무엇이 바뀌는지 적습니다. 단계 안의 자세한 동작은 각 단계에 링크한 문서에 있습니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 담기 `apps/extension/entrypoints/picker.content/` · 패널 `apps/extension/entrypoints/sidepanel/usePinProof.ts` · 검수 촬영 `apps/extension/entrypoints/sidepanel/useReviewRun.ts` · 검수 탭 `apps/extension/entrypoints/review/` · 항목 파일 읽고 쓰기 `packages/shared/src/markdown.ts` · 러너 `apps/runner/` |
| 값의 정본 | 항목 상태와 frontmatter 이름 `packages/shared/src/types.ts` 의 `ItemStatus` 와 `packages/shared/src/markdown.ts`, 처리 기록 제목 `RESULT_HEADING`(`packages/shared/src/markdown.ts`), 패널의 다시 읽기 주기 `usePinProof.ts` 의 주기 갱신 `setInterval`, 요청 상태 `packages/shared/src/runner.ts` |
| 검증 | 하네스 여정 `.claude/skills/verify-pinproof/scripts/journeys/review.mjs`(넘김 표시부터 검수 · 판정까지), `.claude/skills/verify-pinproof/scripts/journeys/agent-link.mjs`(에이전트 연결과 보내기) · E2E `apps/extension/tests/e2e/run.mjs` · `apps/extension/tests/review.test.ts` |

![항목 하나의 순환: PinProof 확장프로그램 · 내 컴퓨터 · .pinproof/ 세 줄에 걸친 담기부터 보관까지](images/workflow.png)

그림은 실행되는 곳을 세 줄로 나눕니다.

| 줄 | 무엇이 있나 |
| --- | --- |
| PinProof 확장프로그램 (Chrome) | 사용자가 보는 화면: 페이지 툴바, 사이드 패널, 검수 탭 |
| 내 컴퓨터 | 에이전트 연결로 등록한 러너와, 러너나 사용자가 실행하는 에이전트(기본 Claude Code) |
| `.pinproof/` | 프로젝트 폴더의 파일. 위 두 줄은 이 파일로만 이야기합니다 |

## 단계

| 단계 | 누가 · 어디서 | 하는 일 | 항목 파일에서 바뀌는 것 | 자세히 |
| --- | --- | --- | --- | --- |
| 01 담기 | 사용자 · 페이지 툴바 | 화면 요소 선택(요소 · 영역 · 텍스트)에 메모를 붙여 지금 카테고리에 담음 | `items/NNN.md` 생성, `status: 대기`, 수정 전 화면 `assets/NNN-before.png` | [요소 · 텍스트 · 영역 담기](../features/capture-page.md) |
| 02 넘기기 | 사용자 · 사이드 패널 | 카테고리의 넘기지 않은 대기 항목을 [프롬프트 복사] 나 보내기로 에이전트에게 넘김 | `sent:` 시각. 보내기면 `requests/<id>.json` 도 생김 | [넘기기, 검수, 보관](../features/handoff-archive.md) |
| 03 처리 | 에이전트 · 내 컴퓨터 | 항목 md 와 증거를 읽고 코드를 고친 뒤 무엇을 왜 바꿨고 어디(브랜치 · 커밋 · 작업 폴더)에 있는지 남김 | `status: 완료`, 끝에 `## 처리 기록`(`- 수정 위치:` 포함) | [러너](runner.md) |
| 04 검수 | 사용자 · 사이드 패널 → 검수 탭 | 패널이 완료 항목을 검수 대기에 띄우고, [검수 시작] 으로 담은 자리를 다시 찍어 전후를 비교. 고친 코드가 다른 워크트리에 있으면 그 워크트리의 개발 서버 주소에서 찍고(러너), 모두 그대로면 검수 탭을 열지 않음 | 수정 후 화면 `assets/NNN-after.png` | [넘기기, 검수, 보관](../features/handoff-archive.md) |
| 05 판정 · 보관 | 사용자 · 검수 탭 | 승인하면 보관함으로, 반려하면 유형과 사유를 적어 대기로 | 승인: `reviewed:` 시각, `items/archive/` 로 이동 · 반려: 처리 기록 끝에 `### 반려`, `sent` 지움, `status: 대기` | [넘기기, 검수, 보관](../features/handoff-archive.md) |

보관함에서 [되돌리기] 를 누르면 처리 기록을 남긴 채 대기로 돌아가, 다음 넘기기에서 재처리로 다뤄집니다.

## 복사와 보내기

02 넘기기에는 두 길이 있고, 03 처리부터는 같은 길로 합쳐집니다.

| | 프롬프트 복사 | 보내기 |
| --- | --- | --- |
| 쓸 수 있을 때 | 언제나 | 그 폴더를 에이전트 연결했고 러너가 켜져 있을 때. 패널의 버튼이 복사 · 보내기 아이콘 두 개로 바뀜 |
| 누가 에이전트를 실행하나 | 사용자가 프롬프트를 원하는 에이전트에 붙여 넣음 | 러너가 설정의 에이전트를 헤드리스로 실행 |
| 남는 것 | `sent:` | `sent:` 와 요청 파일 `requests/<id>.json`(`queued` → `running` → `done` · `failed`) |
| 세션 | 붙여 넣은 곳의 세션 | 앞 요청을 처리한 세션을 이어 감 |

넘기는 내용(항목 파일 목록과 처리 절차)은 두 길이 같아서, 에이전트가 남기는 결과와 그 뒤의 검수도 같습니다. 에이전트 연결은 폴더마다 한 번이며, 폴더를 연결할 때 **에이전트도 연결** 을 켜 두거나 패널 오른쪽 아래 [에이전트 연결] 을 누릅니다. 요청 상태와 러너의 동작은 [러너](runner.md)에 있습니다.

## 반려하고 다시 넘기기

반려는 항목을 처음 상태로 되돌리지 않고, 다음 처리에 쓸 사유를 항목 파일에 쌓습니다.

1. 검수 탭에서 반려 유형을 고르고 사유를 적으면, `## 처리 기록` 끝에 `### 반려` 가 붙고 `sent` 가 지워집니다.
2. `sent` 가 없으니 패널은 이 항목을 "넘기지 않은 대기 항목" 으로 다시 셉니다. 카테고리의 [프롬프트 (+n)] 복사 버튼이나 보내기에 다시 들어갑니다.
3. 에이전트는 항목 파일을 읽을 때 앞의 처리 기록과 반려 사유를 함께 보고 다시 고칩니다. 보내기로 넘기면 러너가 앞 요청의 세션을 이어서 실행하므로, 에이전트는 앞에서 한 작업도 기억합니다.
4. 다시 완료되면 검수 대기로 돌아옵니다.

## 아직 안 되는 것

- 에이전트가 처리하는 도중에 사용자가 끼어들어 방향을 바꾸는 것
- 패널에서 처리 중인 요청을 멈추는 것
- 처리 중의 진행 상황을 패널에서 보는 것

헤드리스 실행이라 지금은 끝날 때까지 기다린 뒤 검수에서 반려로 바로잡습니다. 남은 과제는 [러너 방식으로 전달](../decisions/runner.md#남은-것)에 있습니다.

## 그림 고치기

그림의 원본은 `docs/architecture/images/workflow.html` 입니다. 라이브러리 없이 HTML · CSS · SVG 로 그리고, 글꼴은 `packages/shared/fonts` 의 Paperlogy 를 씁니다. 고친 뒤 저장소 루트에서 PNG 를 다시 만듭니다.

```bash
node .github/scripts/render-diagram.mjs docs/architecture/images/workflow.html
```
