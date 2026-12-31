# PINProof 문서

PINProof 의 문서는 모두 여기서 찾아갑니다. 루트 `README.md` 와 `AGENTS.md` 는 이 목차만 가리킵니다. 하네스(verify-pinproof)와 에이전트 규칙은 이 구조를 근거로 씁니다.

## 동작 원리 (`architecture/`)

어떻게 동작하는지. 코드를 고치기 전에 읽습니다.

| 문서 | 다루는 것 |
| --- | --- |
| [항목 하나의 순환](architecture/workflow.md) | 담기 → 넘기기(복사 · 보내기) → 처리 → 검수 → 판정 · 보관의 전체 길과 단계마다 바뀌는 파일, 반려하고 다시 넘기기(그림) |
| [러너](architecture/runner.md) | 패널의 [보내기] 가 에이전트 실행이 되기까지: 패널 · Chrome 호스트 · 러너의 역할과 수명, 요청 상태, 폴더 찾기, 보안, 성능, 업데이트 |
| [규칙의 생명 주기](architecture/rule-lifecycle.md) | 규칙(스킬)의 초안 → 시험 → 설치 → 사용 → 효과 확인 → 새 버전 · 폐기, 규칙 파일의 버전 표시와 이력, 버전끼리 견주는 법 |
| [PINProof 서버](architecture/server.md) | 넘긴 항목의 원문을 받아 쌓는 셀프호스팅 서버: 실행과 환경 변수, 받는 API 와 응답, 에이전트가 읽는 MCP, DB 스키마, 보안 |
| [저장 구조](architecture/storage.md) | `.pinproof/` 폴더의 파일과 누가 무엇을 쓰는지 |

## 결정 (`decisions/`)

왜 그렇게 정했는지. 이슈 번호와 날짜를 함께 적습니다.

| 문서 | 다루는 것 |
| --- | --- |
| [서비스 컨셉과 방향](decisions/direction.md) | 누구의 어떤 문제를 푸는지, UI 자가 개선 루프의 단계와 지금 상태, 일을 고르는 기준과 이유. 기능 기획 · 우선순위 · 소개 문구를 다룰 때 읽음 |
| [러너 방식으로 전달](decisions/runner.md) | #13 · #46: 러너가 에이전트를 실행, 설치와 연결은 확장프로그램 쪽에서, 화면 문구는 "에이전트 연결", 헤드리스 권한 범위(#51) |
| [넘긴 항목의 원문 수집](decisions/collection.md) | #10: 넘길 때 사용자가 쓴 글을 모음, 보내는 필드, 각자 띄우는 Docker 서버 + MCP, 단계 순서 변경 |

2026-12 이전의 설계와 결정 기록은 `todo/pinproof-design.md` 의 "확정된 결정" 에 있고, 작업할 때 쓴 계획은 `todo/` 에 있습니다. 3단계(항목 구조화)의 설계안은 `todo/plan-db-ready-items.md` 입니다. 진행 상태는 GitHub 이슈와 마일스톤에서 봅니다.

## 절차 (`guides/`)

무엇을 어떤 순서로 하는지.

| 문서 | 다루는 것 |
| --- | --- |
| [설치 · 업데이트](guides/install-update.md) | 릴리스 zip · 소스 빌드로 설치와 갱신, 에이전트 연결(러너 등록) |
| [사용 안내](guides/usage.md) | 담기 · 카테고리 · 배포 주소 · 넘기기 · 에이전트에 보내기 · 검수 · 보관 |
| [개발](guides/development.md) | 테스트 · 타입 검사 · E2E · PR 검사, 알려진 제약 |
| [기여 흐름](guides/contributing.md) | 이슈 · 브랜치 · 커밋 · PR 규칙과 병합까지 |
| [새 버전 내기](guides/release.md) | 확장프로그램 · 소개 페이지 · PINProof Archive · PINProof 서버의 버전 기준과 내는 시점, 태그 순서, 실패했을 때 |
| [PINProof 서버 설치 · 갱신 · 백업](guides/server.md) | Docker 로 서버 띄우기(레지스트리 · 폐쇄망 이미지 파일 · 소스 빌드), 갱신, 백업과 되살리기, 다른 장비로 옮기기 |
| [PINProof 서버 직접 확인하기](guides/server-manual-test.md) | 사람이 처음부터 끝까지 따라 하는 확인 순서: 확장프로그램 빌드, Docker 로 띄우기, 연결 · 넘기기 · MCP 조회, 꺼짐과 다시 보내기, 백업 · 되살리기 |
| [제품 이름 바꾸기](guides/rename-brand.md) | 이름 상수와 한 번에 바꾸는 스크립트, 바꾸지 않는 식별자 |

## 팀에 나눠 주는 안내 (`guide/`)

저장소를 보지 않는 사람에게 파일 하나로 전달하는 HTML 입니다. 자세한 절차의 정본은 `guides/` 이고, 명령이 바뀌면 함께 고칩니다.

| 문서 | 다루는 것 |
| --- | --- |
| [사내망 설치 가이드](guide/team-install.html) | 사내망 · 폐쇄망에 서버를 띄우고 팀원이 확장프로그램을 연결하기까지의 짧은 순서. 정본은 [PINProof 서버 설치](guides/server.md) |

## 기능 (`features/`)

기능마다 기대 동작과 검증 방법. verify-pinproof 하네스 여정의 근거입니다. 조작 규칙은 [기능 지도](features/README.md)에 있습니다.

| 문서 | 다루는 것 |
| --- | --- |
| [프로젝트 폴더 연결](features/connect-folder.md) | 폴더 연결, WORKFLOW.md 생성 · 업데이트, git 무시 설정 |
| [요소 · 텍스트 · 영역 담기](features/capture-page.md) | 페이지 툴바, 팝오버 메모, 번호 마커 |
| [저장하는 동안의 패널](features/saving.md) | 저장 중 버튼 · 스피너, 저장 대기 상자 |
| [업데이트](features/apply-build.md) | 버튼 하나로 확장프로그램의 새 빌드와 처리 절차를 최신으로 바꾸기 |
| [카테고리](features/categories.md) | 만들기 · 고르기 · 이름 바꾸기 · 삭제, 항목 옮기기 |
| [PINProof 서버 연결](features/server-connect.md) | 서버 주소 · 토큰으로 연결, 넘길 때 원문 보내기, 쌓아 두고 다시 보내기 |
| [PINProof Archive 의 로컬과 DB](features/archive-server.md) | Archive 에서 서버 연결, 로컬 항목과 넘김 이력 합치기, 전체 · 로컬 · DB 로 거르기 |
| [넘기기, 검수, 보관](features/handoff-archive.md) | 프롬프트 복사와 넘김 표시, 검수, 보관, 되돌리기 |
| [에이전트 연결과 보내기](features/agent-link.md) | 에이전트 연결, 복사 · 보내기 아이콘, 요청과 처리 알림 |

## 다른 곳에 있는 문서

| 위치 | 다루는 것 |
| --- | --- |
| `AGENTS.md` | 제품 방향 요약, 저장소 구성, 명칭, 로드맵, 실행 명령, 프로젝트 규칙(에이전트가 먼저 읽음) |
| `CLAUDE.md` | `AGENTS.md` 를 불러오는 파일. Claude Code 에만 해당하는 지침을 둠 |
| `apps/runner/README.md` | 러너 실행 · 개발 방법 |
| `.claude/skills/update-pinproof/SKILL.md` | 에이전트가 따르는 설치 · 업데이트 · 릴리스 절차 |
| `.claude/skills/verify-pinproof/SKILL.md` | 하네스 헬퍼와 실행 방법 |

## 문서 틀

`architecture/` · `decisions/` · `guides/` · `features/` 의 문서는 제목과 한 문단 소개 뒤에 같은 요약 표를 둡니다.

| 구분 | 내용 |
| --- | --- |
| 이슈 | (`decisions/` 만) 결정한 이슈와 PR 번호, 날짜 |
| 관련 코드 | 이 문서가 설명하는 코드의 위치 |
| 값의 정본 | 숫자 · 이름 · 경로를 정하는 상수와 파일. 문서에 숫자를 다시 적지 않고 여기를 가리킵니다 |
| 검증 | 이 동작을 확인하는 테스트 파일, 하네스 여정, 검사 |

- 새 문서는 성격에 맞는 폴더에 두고 이 목차에 줄을 더합니다.
- 문서를 옮기거나 이름을 바꾸면 그 문서를 가리키던 곳(스킬, 하네스 여정 주석, 워크플로 주석, 다른 문서)도 고칩니다.
- `npm run check:docs`(`.github/scripts/check-docs.mjs`)가 PR 검사에서 확인합니다: 마크다운의 상대 링크와 `#제목` 앵커, 문서 · 스킬에 백틱으로 적은 저장소 경로, 스크립트 · 워크플로 주석의 문서 경로, 위 요약 표, 이 목차가 `docs/` 의 모든 문서를 가리키는지.
