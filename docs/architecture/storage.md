# 저장 구조

PINProof 의 기록은 모두 사용자가 연결한 프로젝트 폴더의 `.pinproof/` 에 일반 파일로 저장됩니다. 확장프로그램 · 에이전트 · PINProof Archive 가 같은 파일을 읽고 씁니다. 편집용 원본과 저장하지 못한 자료만 브라우저(IndexedDB)에 둡니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 파일 읽기 · 쓰기 `apps/extension/lib/fs.ts`, 폴더 연결 `apps/extension/lib/connect.ts`, 브라우저 저장 `apps/extension/lib/db.ts`, 항목 md 형식 `packages/shared/src/markdown.ts` · `packages/shared/src/types.ts`, 항목 md 를 DB 행으로 바꾸기 `packages/shared/src/itemRecord.ts`, 처리 절차 `apps/extension/lib/templates.ts`, PINProof Archive 읽기 `apps/web/src/` |
| 값의 정본 | 폴더 · 파일 이름 `apps/extension/lib/fs.ts` 위쪽 상수(`NOTES_DIR` 등)와 `ITEMS_DIR` · `CATEGORIES_FILE`, 기본 카테고리 `DEFAULT_CATEGORY` 와 처리 기록 제목 `RESULT_HEADING`(`packages/shared/src/`), 처리 절차 버전 `WORKFLOW_VERSION`(`apps/extension/lib/templates.ts`), 러너 파일 `packages/shared/src/runner.ts` |
| 검증 | `apps/extension/tests/markdown.test.ts`, `apps/extension/tests/itemRecord.test.ts`(DB 행 변환), `apps/extension/tests/storage.test.ts`, 하네스가 내보내는 `opfs/.pinproof/` 증거([기능 문서](../features/README.md)) |

```
프로젝트/
├ .pinproof/
│  ├ WORKFLOW.md
│  ├ categories.json                # ["카테고리 없음", "UI·UX 개선", …] 비어 있는 카테고리도 유지
│  ├ items/
│  │  ├ 013.md                      # 항목 1개 = md 1개 (category·status·sent 는 frontmatter)
│  │  ├ assets/013.png
│  │  └ archive/                    # 승인해 보관한 항목 (013.md, assets/013.png, 예전 버전이 검수 때 찍은 assets/013-after.png)
│  ├ requests/                     # 에이전트에 보낸 요청 (러너, 아래 참고)
│  ├ runner/                       # 러너의 연결 표시 · 세션 · 로그 · 프로젝트 표시
│  ├ 012-대시보드-총합-불일치.md     # 카테고리 이전의 옛 기록 (읽기 전용)
│  ├ assets/012/A.png …
│  └ archive/
└ .git/info/exclude                 # ".pinproof/" 한 줄 (내 컴퓨터에만)

~/.claude/commands/pinproof.md      # /pinproof 커맨드 (개인 설정)
```

- md의 `## 처리 기록` 아래는 익스텐션이 덮어쓰지 않습니다. 검수에서 반려할 때만 이유를 맨 끝에 덧붙입니다. 메모를 고치거나 카테고리를 옮겨 항목을 다시 써도 처리 기록과 파일에 적힌 `status`는 그대로 둡니다. `status`는 에이전트가 완료로 바꾸거나 사용자가 반려 · 되돌리기 할 때 바뀝니다.
- 항목 번호는 폴더 전체에서 이어집니다(옛 기록 번호 다음부터).
- 항목의 메모 수정·옮기기는 그 항목을 만든 브라우저·주소에서만 됩니다(편집용 원본을 브라우저 IndexedDB에 둡니다).

러너가 쓰는 `.pinproof/requests/` 와 `.pinproof/runner/` 는 [러너](runner.md)에 있습니다. 항목 md 를 DB 행으로 옮길 수 있는 다음 형식(3단계)은 `todo/plan-db-ready-items.md` 의 순서로 넣고 있습니다. 지금은 읽기만 두 형식을 모두 받고, 파일은 아직 지금 형식으로 씁니다.
