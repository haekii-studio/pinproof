// 서버 주소에서 여는 PINProof Archive(apps/web 의 빌드 결과). 화면 파일에는 데이터가 없고,
// 데이터는 화면이 토큰을 붙여 GET /v1/events 로 읽는다. CSP 로 다른 주소는 부르지 못한다(폐쇄망에서도 그대로 보임).

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVE_NAME } from '../../../packages/shared/src/brand.mjs';

/** `npm run build:web` 이 만드는 폴더. 이미지에서는 Dockerfile 이 같은 자리에 넣는다 */
export const ARCHIVE_DIR = fileURLToPath(new URL('../../web/dist/', import.meta.url));

/** 화면이 자기를 준 서버에 바로 연결하도록 알리는 표시. 읽는 쪽은 apps/web/src/shared/config/served-host.ts */
export const SERVED_META = '<meta name="pinproof-server" content="self" />';

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const PAGE_HEADERS = {
  'Content-Type': TYPES['.html'],
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
};

/** @typedef {{ status: number, body: Buffer, headers: Record<string, string> }} ArchiveFile */

/**
 * 화면 파일을 켤 때 한 번 읽어 두고, 경로로 찾는 함수를 돌려준다. 읽어 둔 파일만 주므로 폴더 밖은 열리지 않는다.
 * @param {string} [dir]
 * @returns {(path: string) => ArchiveFile | undefined}
 */
export function loadArchive(dir = ARCHIVE_DIR) {
  /** @type {Map<string, ArchiveFile>} */
  const files = new Map();
  const index = join(dir, 'index.html');
  const built = existsSync(index);
  if (built) {
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      const full = join(entry.parentPath, entry.name);
      if (entry.isDirectory() || full === index) continue;
      const path = `/${relative(dir, full).split(sep).join('/')}`;
      files.set(path, {
        status: 200,
        body: readFileSync(full),
        headers: {
          'Content-Type': TYPES[extname(full)] ?? 'application/octet-stream',
          // assets/ 는 이름에 내용의 해시가 있어 바뀌지 않는다
          'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
        },
      });
    }
  }
  const page = built
    ? { status: 200, body: Buffer.from(readFileSync(index, 'utf8').replace('</head>', `${SERVED_META}</head>`)), headers: PAGE_HEADERS }
    : {
        status: 503,
        body: Buffer.from(`${ARCHIVE_NAME} 화면이 아직 없습니다. 저장소에서 npm run build:web 을 실행하고 서버를 다시 켜 주세요.\n`),
        headers: { 'Content-Type': TYPES['.txt'], 'Cache-Control': 'no-store' },
      };
  const home = { status: 302, body: Buffer.alloc(0), headers: { Location: '/archive', 'Cache-Control': 'no-store' } };
  return (path) => (path === '/' ? home : path === '/archive' ? page : files.get(path));
}
