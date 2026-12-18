/** 지금 화면의 주소(경로 + ?쿼리 + #해시) */
export function currentRoute(): string {
  return location.pathname + location.search + location.hash;
}
