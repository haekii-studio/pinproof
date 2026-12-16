# 항목 md 를 DB 행으로 바로 옮길 수 있게 구조화

> 2026-12-16 · 설계안(구현 전)

## 목표

항목 하나 = md 하나(`.pinproof/items/013.md`) 구조는 그대로 둔다. 대신 **md 파일 하나만 읽어도 DB 행을 빠짐없이 만들 수 있게** frontmatter 를 정리한다. 나중에 DB 로 옮길 때 본문 마크다운을 정규식으로 긁지 않고, frontmatter 를 YAML 로 읽어 그대로 넣는다.

## 지금 형식의 문제

| 문제 | 지금 | DB 로 옮길 때 |
| --- | --- | --- |
| 증거 상세가 본문에만 있음 | selector · 텍스트 · 참조 · 영역 · 네트워크 호출이 `- URL: …` 같은 한국어 글머리로만 남음 | 본문을 다시 파싱해야 하고, 글머리 문구가 바뀌면 깨짐. 컴포넌트 체인 · 영역 좌표 등은 일부만 남아 원래 값으로 되돌릴 수 없음 |
| 보관 여부가 폴더 위치 | `items/archive/` 에 있으면 보관 | 파일만 떼어 보면 상태를 알 수 없음. 보관한 시각도 없음 |
| 처리 기록이 자유 형식 | `## 처리 기록` 아래 에이전트가 자유롭게 씀. 웹은 `이슈:` · `요약:` 같은 단어를 추측해서 뽑음 | 처리 횟수 · 반려 이력 · 수정 파일을 안정적으로 뽑을 수 없음 |
| 시각에 시간대가 없음 | `2026-12-14T15:30` (로컬 시각) | 다른 시간대의 데이터와 섞으면 순서가 어긋남 |
| 값이 한국어 표시명 | `status: 대기`, `kind: 요소` | 표시 문구를 바꾸면 데이터 값도 바뀜 |
| 프로젝트 식별자가 없음 | 웹이 폴더 이름으로 추정 | 같은 이름의 폴더가 두 개면 구분할 수 없음 |
| 형식 버전이 없음 | 파일만 보고 어느 형식인지 모름 | 형식을 바꿀 때 이전 파일을 가려낼 수 없음 |

## 원칙

1. **frontmatter 가 원본, 본문은 보기용.** DB 에 들어갈 값은 전부 frontmatter 에 둔다. 본문(`# #013 …` · 증거 설명)은 사람과 에이전트가 읽기 위한 렌더링이며, 프로그램은 본문을 다시 파싱하지 않는다.
2. **frontmatter 키 = DB 열 이름.** 키는 영어 `snake_case`, 값은 바뀌지 않는 코드값(`pending`)으로 쓴다. 한국어 표시명은 화면에서 붙인다.
3. **한 파일 = 한 `items` 행 + 그 자식 행.** 중첩된 값(증거 대상, 네트워크 호출, 처리 이력)은 자식 테이블 또는 JSON 열로 바로 옮길 수 있는 모양으로 둔다.
4. **에이전트가 고치는 범위는 지금과 같게 좁게.** 에이전트는 `status` 와 처리 기록(그리고 이슈 묶음 두 키)만 쓴다. 긴 YAML 목록을 에이전트가 직접 고치게 하지 않는다.
5. **시각은 시간대를 포함한 ISO 8601.** 예: `2026-12-16T10:42:00+09:00`.

## DB 구조 (목표)

```
projects        1 ─┬─ N  categories
                   └─ N  items  1 ─┬─ N  item_requests     (네트워크 증거의 호출 목록)
                                   ├─ N  item_assets       (스크린샷 · 검수 후 화면 · 붙여넣은 이미지)
                                   └─ N  item_events       (처리 · 재처리 · 반려 · 승인 · 되돌리기)
```

### projects — `.pinproof/project.json` (새 파일)

| 열 | 타입 | 출처 |
| --- | --- | --- |
| `id` | uuid | 폴더를 처음 연결할 때 만든다 |
| `name` | text | 기본값은 폴더 이름. 사용자가 바꿀 수 있다 |
| `created_at` | timestamptz | 처음 연결한 시각 |
| `schema_version` | int | `.pinproof/` 형식 버전 |

### categories — `.pinproof/categories.json`

지금 `["미분류", "데이터 정합성"]` 배열 그대로 둔다. 배열 순서가 `position` 이다. 행 키는 (`project_id`, `name`).

### items — 항목 md 의 frontmatter

| 열 | 타입 | 지금 키 | 비고 |
| --- | --- | --- | --- |
| `id` | uuid | (없음) | 새로 추가. 프로젝트가 여러 개여도 겹치지 않는 키 |
| `project_id` | uuid | (없음) | `project.json` 의 `id` |
| `no` | int | `id` | 화면의 `#013`. 프로젝트 안에서만 고유 |
| `category` | text | `category` | |
| `status` | enum | `status` | `pending` · `done` · `archived` |
| `kind` | enum | `kind` | `element` · `container` · `text` · `region` · `network` · `paste` |
| `note` | text | `note` | 사용자의 요청 내용 |
| `app` | text | `app` | 담은 사이트의 origin |
| `env` | enum | `env` | `local` · `deployed` |
| `url` | text | (본문) | 담은 페이지의 전체 주소 |
| `route` | text | `page` | |
| `page_title` | text | (본문) | |
| `viewport_width` | int | (본문) | |
| `created_at` | timestamptz | `created` | |
| `updated_at` | timestamptz | `updated` | 사용자가 메모 · 증거를 고친 시각 |
| `sent_at` | timestamptz | `sent` | 프롬프트로 넘긴 마지막 시각 |
| `done_at` | timestamptz | (없음) | 에이전트가 `done` 으로 바꾼 시각. 확장프로그램이 감지해 적는다 |
| `reviewed_at` | timestamptz | `reviewed` | 검수에서 승인한 시각 |
| `archived_at` | timestamptz | (없음) | 보관한 시각. 되돌리면 지운다 |
| `issue_key` | text | `issue` | 에이전트가 여러 항목을 한 이슈로 묶을 때 |
| `issue_reason` | text | `issue_reason` | 묶은 기준 |
| `target` | jsonb | (본문) | 증거 대상 상세. 아래 참고 |
| `body_md` | text | (본문 전체) | 보기용 본문 원문 그대로. 검색 · 백업용 |
| `schema_version` | int | (없음) | 항목 형식 버전 |

`target` 은 증거 종류마다 모양이 달라서 열로 펼치지 않고 JSON 한 칸에 둔다. 지금 `Evidence` 타입의 값을 그대로 담는다.

```yaml
target:
  selector: "section.summary-grid > div:nth-child(3) > strong"
  tag: strong
  label: 총합
  text: "₩48,187,600"
  component:
    framework: react
    chain: [SummaryCard, BillingSummaryPage]
    source: "src/pages/billing/SummaryCard.tsx:48"
    source_approx: false
  quote: { exact: …, prefix: …, suffix: … }   # text 증거일 때
  rect: { x: 0, y: 0, width: 0, height: 0 }   # region 증거일 때
  region_texts: […]
  children: [{ selector: …, tag: …, text: … }]
  table: { headers: […], visible_rows: 24 }   # container 증거일 때
  pasted_text: …                              # paste 증거일 때
```

`html`(요소의 HTML 조각)은 길어서 frontmatter 에 넣지 않고 지금처럼 본문의 코드 블록에만 둔다. DB 에서는 `body_md` 로 남는다.

### item_requests — 네트워크 증거의 호출 목록

frontmatter 의 `requests` 목록 한 줄이 행 하나다. 응답 앞부분(`body_preview`)은 길어서 본문 코드 블록에만 두고, frontmatter 에는 번호로 연결한다.

| 열 | 타입 |
| --- | --- |
| `item_id` · `seq` | 키 |
| `method` · `url` · `route` | text |
| `status` · `duration_ms` · `size` | int |
| `requested_at` | timestamptz |
| `body_preview` | text (본문의 `seq` 번째 코드 블록) |

### item_assets — 이미지

| 열 | 값 |
| --- | --- |
| `item_id` · `role` | `before`(담을 때 스크린샷) · `after`(검수 때 다시 찍은 화면) · `paste`(붙여넣은 이미지) |
| `path` | `items/assets/013.png` 처럼 `.pinproof/` 기준 상대 경로 |

frontmatter 에 `assets:` 목록으로 적는다. 지금은 파일 이름 규칙(`013.png`, `013-after.png`)으로만 알 수 있다.

### item_events — 처리 이력

`## 처리 기록` 의 `###` 한 덩어리가 행 하나다.

| 열 | 값 |
| --- | --- |
| `item_id` · `seq` | 키 |
| `type` | `processed`(처리) · `reprocessed`(재처리) · `rejected`(반려) · `approved`(승인) · `restored`(보관함에서 되돌림) |
| `actor` | `agent` · `user` |
| `at` | 시각 |
| `cause` · `summary` · `verify` | 에이전트가 쓴 원인 · 요약 · 확인 방법 |
| `files` | text[] 수정한 파일 |
| `reject_type` · `reject_note` | 반려일 때 |
| `body_md` | 그 덩어리의 원문 |

에이전트에게 YAML 목록을 고치게 하지 않으려고, 처리 기록은 **마크다운 그대로 두되 형식을 고정**한다.

```
## 처리 기록

### 2026-12-16T10:42+09:00 · 처리
- 원인: …
- 요약: …
- 수정한 파일: `src/entities/billing/calcTotal.ts`, `src/pages/billing/SummaryCard.tsx`
- 확인 방법: …

### 2026-12-16T11:05+09:00 · 반려
- 반려 유형: 그대로임
- 반려 메모: …
```

- 제목 줄은 `### <시각> · <처리|재처리|반려|승인|되돌림>` 로 고정한다. 글머리 이름도 위 다섯 가지(원인 · 요약 · 수정한 파일 · 확인 방법 · 반려 유형/메모)로 고정한다.
- 에이전트는 처리 · 재처리만 쓰고, 반려 · 승인 · 되돌림은 확장프로그램과 웹이 쓴다.
- 파서는 이 고정 형식만 읽는다. 지금처럼 `이슈:` · `근거:` 같은 단어를 추측해서 찾지 않는다. 형식에 맞지 않는 옛 기록은 `body_md` 에만 남긴다.

## 바뀐 뒤의 항목 파일 예시

```markdown
---
schema_version: 2
id: 6f1c2a9e-4b7d-4e1a-9c3f-2d8b5e7a1c04
project_id: 0b9e…
no: 24
category: "데이터 정합성"
status: done
kind: element
note: "상단 총합 카드 금액이 하단 테이블 합계와 12,400원 차이남"
app: http://localhost:5173
env: local
url: "http://localhost:5173/billing/summary?month=2026-11"
route: "/billing/summary?month=2026-11"
viewport_width: 1440
created_at: 2026-11-18T09:05:00+09:00
sent_at: 2026-11-18T09:12:00+09:00
done_at: 2026-11-18T10:40:00+09:00
issue_key: "ISSUE-104"
issue_reason: "요약 카드 · 테이블 합계 · API 응답이 같은 VAT 반올림 누락에서 발생"
target:
  selector: "section.summary-grid > div:nth-child(3) > strong"
  tag: strong
  text: "₩48,187,600"
  component: { framework: react, chain: [SummaryCard, BillingSummaryPage], source: "src/pages/billing/SummaryCard.tsx:48" }
assets:
  - { role: before, path: items/assets/024.png }
---

# #024 · 데이터 정합성

## 요소 — /billing/summary?month=2026-11
- URL: http://localhost:5173/billing/summary?month=2026-11
- 메모: 상단 총합 카드 금액이 하단 테이블 합계와 12,400원 차이남
- 참조: `<strong> in SummaryCard › BillingSummaryPage (src/pages/billing/SummaryCard.tsx:48)`
…

## 처리 기록

### 2026-11-18T10:40+09:00 · 처리
- 원인: 환불 건의 VAT 반올림 순서가 서버 정산 로직과 다름
- 요약: 환불 건 VAT 반올림 순서를 서버와 맞춤
- 수정한 파일: `src/entities/billing/calcTotal.ts`, `src/pages/billing/SummaryCard.tsx`
- 확인 방법: /billing/summary?month=2026-11 에서 카드와 표 합계가 같은지 본다
```

## 누가 어떤 키를 쓰나

| 키 | 쓰는 곳 |
| --- | --- |
| `status: pending → done`, `## 처리 기록` 의 처리 · 재처리, `issue_key` · `issue_reason` | 에이전트 (WORKFLOW.md) |
| 그 밖의 frontmatter 전부, 반려 · 승인 · 되돌림 기록, `done_at` · `reviewed_at` · `archived_at` | 확장프로그램 |
| 보관 · 되돌리기 · 삭제 (`status` · `archived_at` · 이벤트) | 확장프로그램, PinProof Archive |

`status: archived` 와 `items/archive/` 위치는 함께 바뀐다. 둘이 어긋나면 파일 위치를 우선하고 다음에 쓸 때 맞춘다.

## DB 로 옮기는 방법

1. `project.json` → `projects` 한 행, `categories.json` → `categories`.
2. `items/*.md` 와 `items/archive/*.md` 를 하나씩 읽어 frontmatter 를 YAML 로 파싱 → `items` 한 행. `requests` · `assets` 는 자식 행으로.
3. 본문의 `## 처리 기록` 을 고정 형식대로 나눠 `item_events` 로.
4. 이미지 파일은 저장소(예: 오브젝트 스토리지)에 올리고 `item_assets.path` 를 새 주소로 바꾼다.

이 변환 함수는 `packages/shared` 에 두고, 웹의 PinProof Archive 도 같은 함수로 화면 모델을 만든다. 그러면 "화면에 보이는 데이터 = DB 에 들어갈 데이터" 가 된다. 같은 함수로 PinProof Archive 에 "JSONL 내보내기" 를 붙이면 DB 이관 전에도 한 파일로 뽑아 볼 수 있다.

## 옮겨 가는 방법 (기존 파일)

- **읽기는 두 형식 모두.** `schema_version` 이 없으면 지금 형식(v1)으로 읽고, 키 이름을 새 이름으로 바꿔 해석한다(`id` → `no`, `대기` → `pending`, `완료` → `done`, `items/archive/` 위치 → `archived`).
- **쓰기는 새 형식만.** 확장프로그램이 항목을 다시 쓸 때(메모 수정, 넘김, 검수 등) 새 형식으로 쓴다.
- **v1 에서 되살릴 수 없는 값**(이미 본문에만 남은 컴포넌트 체인 · 영역 좌표 등)은 확장프로그램의 IndexedDB 편집용 원본에 있으면 채우고, 없으면 비워 둔다. `body_md` 에는 원문이 그대로 남는다.
- **처리 기록 형식**은 WORKFLOW.md 버전을 올려(v6 → v7) 에이전트에게 새 제목 줄 · 글머리를 알린다. 이미 쓰인 옛 처리 기록은 고치지 않는다.

## 정해야 할 것

| # | 질문 | 제안 |
| --- | --- | --- |
| 1 | `status` 값을 영어 코드로 바꿀까 | 바꾼다(`pending` · `done` · `archived`). 화면과 WORKFLOW.md 에는 한국어로 보여 준다. 에이전트가 `대기`/`완료` 를 써도 읽기는 받아 준다 |
| 2 | 파일 이름 | `013.md` 를 그대로 쓴다. 파일 이름은 `no`, DB 키는 `id`(uuid) |
| 3 | 시각의 시간대 | 기록하는 컴퓨터의 시간대를 붙인다(`+09:00`) |
| 4 | `target` 을 frontmatter 에 둘까, 옆 파일(`013.json`)로 뺄까 | frontmatter 에 둔다. 파일 하나 = 행 하나 원칙을 지킨다. 길어지는 `html` · 응답 본문만 본문 코드 블록에 둔다 |
| 5 | 작업 순서 | ① shared 에 v2 타입 · 렌더러 · 파서(+ v1 읽기) ② 확장프로그램 쓰기를 v2 로 ③ WORKFLOW v7 ④ 웹이 같은 파서 사용 ⑤ JSONL 내보내기 |

## 작업

- [ ] 1. `packages/shared`: `ItemRecord`(v2) 타입, frontmatter 렌더러 · 파서, v1 → v2 해석, 처리 기록 고정 형식 파서, 단위 테스트
- [ ] 2. `apps/extension`: 항목 쓰기 · 보관 · 되돌리기 · 검수를 v2 로, `project.json` 만들기, `done_at` 감지, 시각에 시간대 붙이기
- [ ] 3. `templates.ts`: WORKFLOW v7 (status 코드값, 처리 기록 고정 형식)
- [ ] 4. `apps/web`: `parseItemDetail` 을 shared 파서로 바꾸고 추측 파싱(`extractIssueMetadata` 의 단어 찾기) 제거, 샘플 데이터 v2 로
- [ ] 5. PinProof Archive 에 JSONL 내보내기
- [ ] 6. verify-pinproof 로 담기 · 처리 · 검수 · 보관 · 되돌리기를 실제 브라우저에서 확인
