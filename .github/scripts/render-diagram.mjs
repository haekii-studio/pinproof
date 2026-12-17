// 문서 그림의 HTML 원본을 같은 이름의 PNG 로 캡처한다(.canvas 영역, 2배율).
// 사용: node .github/scripts/render-diagram.mjs docs/architecture/images/workflow.html
// 그림을 쓰는 문서: docs/architecture/workflow.md
// Playwright 는 apps/extension 의 개발 의존성을 쓴다. 브라우저가 따로 있으면 CHROMIUM_PATH 로 경로를 준다.
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const src = process.argv[2];
if (!src || !src.endsWith('.html')) {
  console.error('사용: node .github/scripts/render-diagram.mjs <그림.html>');
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '../..');
const { chromium } = createRequire(path.join(root, 'apps/extension/package.json'))('playwright');
const file = path.resolve(src);
const out = file.replace(/\.html$/, '.png');

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.canvas').screenshot({ path: out });
  console.log(`그림을 만들었습니다: ${path.relative(root, out)}`);
} finally {
  await browser.close();
}
