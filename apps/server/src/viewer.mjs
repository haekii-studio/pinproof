// 쌓인 넘김을 브라우저에서 표로 보는 읽기 전용 화면(GET /). 화면 파일에는 데이터가 없고,
// 데이터는 화면이 토큰을 붙여 GET /v1/events 로 읽는다. 외부 주소는 부르지 않는다(폐쇄망에서도 그대로 보임).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BRAND } from '../../../packages/shared/src/brand.mjs';

const SHARED = new URL('../../../packages/shared/', import.meta.url);
const FONTS = ['Paperlogy-4Regular.woff2', 'Paperlogy-6SemiBold.woff2'];

/** 화면이 쓰는 파일을 켤 때 한 번 읽어 둔다. @returns {Map<string, { body: Buffer, headers: Record<string, string> }>} */
export function loadViewer() {
  const html = readFileSync(new URL('./viewer.html', import.meta.url), 'utf8')
    .replaceAll('{{BRAND}}', BRAND)
    .replace('{{TOKENS}}', () => readFileSync(new URL('tokens.css', SHARED), 'utf8'));
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  const hash = createHash('sha256').update(script).digest('base64');
  const files = new Map([
    [
      '/',
      {
        body: Buffer.from(html),
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          // 이 화면의 스크립트만 돌고, 같은 서버만 부르고, 다른 페이지에 끼워 넣지 못한다
          'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
          'Referrer-Policy': 'no-referrer',
        },
      },
    ],
  ]);
  for (const name of FONTS) {
    files.set(`/fonts/${name}`, {
      body: readFileSync(new URL(`fonts/${name}`, SHARED)),
      headers: { 'Content-Type': 'font/woff2', 'Cache-Control': 'public, max-age=86400' },
    });
  }
  return files;
}
