/**
 * PINProof 서버에 연결할 때 확장프로그램과 웹이 함께 쓰는 주소 규칙.
 */

/** 연결 창에 미리 채워 두는 주소. 대부분 같은 컴퓨터에 서버를 띄운다(포트는 apps/server/compose.yaml) */
export const DEFAULT_HOST = 'http://localhost:8787';
/** PINProof 서버가 여는 PINProof Archive 의 주소. 연결한 서버가 없으면 같은 컴퓨터의 서버로 본다 */
export const archiveUrl = (host: string | null): string => `${host ?? DEFAULT_HOST}/archive`;
/** apps/server/compose.yaml 로 켰을 때의 컨테이너 이름(프로젝트 이름-서비스 이름-번호) */
export const SERVER_CONTAINER = 'pinproof-server-1';
/** 이미지 안의 서버 명령(apps/server/Dockerfile) */
export const SERVER_COMMAND = 'pinproof-server';
/** 토큰을 보는 터미널 명령 */
export const TOKEN_COMMAND = `docker exec ${SERVER_CONTAINER} ${SERVER_COMMAND} token`;

/**
 * 서버 주소를 맞춘다: 앞뒤 공백 · 끝의 / 를 지우고, http(s) 가 아니거나 주소가 아니면 null.
 * 리버스 프록시 아래 경로(https://host/pinproof)도 받는다
 */
export function normalizeHost(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/** 토큰과 원문이 암호화되지 않고 오가는 주소(내 컴퓨터는 뺌) */
export function isInsecureHost(host: string): boolean {
  try {
    const url = new URL(host);
    return url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}
