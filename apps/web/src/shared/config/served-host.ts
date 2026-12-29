/**
 * PINProof 서버가 이 화면을 직접 준 경우 그 서버의 주소, 아니면(개발 서버 · 따로 둔 웹) null.
 * 표시를 넣는 쪽은 apps/server/src/archive.mjs 의 SERVED_META.
 */
export const SERVED_HOST: string | null =
  typeof document !== 'undefined' &&
  document.querySelector('meta[name="pinproof-server"]')
    ? window.location.origin
    : null;
