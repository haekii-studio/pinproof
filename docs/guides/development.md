# 개발

저장소를 받아 확장프로그램 · 웹 · 러너를 고치고 검사하는 절차입니다. 저장소 구성과 명령 목록은 루트 `AGENTS.md` 의 "실행과 검증" 에 있습니다.

| 구분 | 내용 |
| --- | --- |
| 관련 코드 | 루트 `package.json`(명령), `.github/workflows/pr-check.yml`(PR 검사), `apps/extension/tests/`, `apps/runner/test/`, `.claude/skills/verify-pinproof/` |
| 값의 정본 | 명령은 루트 `package.json` 의 `scripts`, PR 검사 단계는 `.github/workflows/pr-check.yml` |
| 검증 | PR 검사 `check`(로컬 퍼스트 · 문서 · 타입 · 단위 테스트 · 빌드) |

```bash
npm test                                         # 전체 단위 테스트 (Vitest)
npm run compile                                  # 전체 타입 검사
npm --workspace=@pinproof/extension run test:e2e # Playwright Chromium에 익스텐션을 올려 끝까지 검증
```

E2E는 폴더 선택 창을 자동화할 수 없어 익스텐션 OPFS를 프로젝트 폴더 대신 쓰고(`?opfs=1`), 테스트 빌드에만 `<all_urls>`를 넣어 스크린샷을 허용합니다. 아이콘을 눌러 스크린샷이 허용되는 흐름은 `.claude/skills/verify-pinproof/scripts/journeys/permission.mjs`로 확인합니다.

PR을 올리면 GitHub Actions(`.github/workflows/pr-check.yml`)가 로컬 퍼스트 검사, 문서 검사(`npm run check:docs`), 설치, 타입 검사, 단위 테스트, 빌드를 실행합니다. E2E는 실행하지 않으므로, 화면이나 담기 흐름을 바꿨다면 PR을 올리기 전에 직접 실행합니다.

확장프로그램 · 소개 페이지 · PINProof Archive 의 버전을 올리는 기준과 방법은 [새 버전 내기](release.md)에 있습니다.

## 알려진 제약

- 소스 위치: React 19는 소스맵으로 원본 줄을 복원합니다. 빌드 플러그인이 소스맵을 잇지 않는 경우(예: StyleX)는 Vite의 `?raw`로 실제 파일과 대조해 요소의 속성으로 줄을 다시 찾고, 찾지 못하면 "근처"로 표시합니다.
- 가상 스크롤 목록은 화면에 보이는 행만 DOM에 있으므로 "보이는 행 수"는 전체가 아닐 수 있습니다(WORKFLOW.md가 Claude에게 데이터 출처로 확인하라고 안내).
- 폴더 권한: Chrome 은 폴더 핸들을 쥔 문서가 모두 닫히면 권한을 거둡니다. 패널을 닫아도 이어지도록 숨은 문서가 쥐고 있지만, Chrome 을 껐다 켜거나 확장프로그램을 다시 켜면 [폴더 다시 연결] 을 한 번 눌러야 합니다. 자세한 동작은 [프로젝트 폴더 연결](../features/connect-folder.md)에 있습니다.
- Chrome 사이드 패널에서 폴더 선택 창이 막히는 환경이면 자동으로 별도 탭(`connect.html`)에서 고르게 합니다.

화면 동작을 실제 브라우저에서 증명하는 방법은 verify-pinproof 스킬(`.claude/skills/verify-pinproof/SKILL.md`)과 [기능 문서](../features/README.md)에 있습니다. 기여 흐름은 [기여 흐름](contributing.md), 버전을 올리는 방법은 [새 버전 내기](release.md)에 있습니다.
