// 제품 이름의 정본. 화면 · 매니페스트 · WORKFLOW · 러너 문구가 모두 이 값을 쓴다.
// 이름을 바꿀 때는 이 파일을 직접 고치지 말고 `npm run rename:brand -- <새 이름>` 을 실행한다.
// 문서 · 주석 · 테스트에 적힌 이름까지 함께 바꾼다(docs/guides/rename-brand.md).
// 식별자(.pinproof/ · @pinproof/* · /pinproof · pinproof-runner · usePinProof 같은 코드 이름)는 바꾸지 않는다.

/** 제품 이름 */
export const BRAND = 'PINProof';

/** 웹의 보관 화면 이름 */
export const ARCHIVE_NAME = `${BRAND} Archive`;
