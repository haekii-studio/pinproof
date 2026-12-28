/**
 * 권한 여정: 설치용 빌드와 같은 권한(<all_urls> 없음)에서 아이콘을 눌러야 담을 때 스크린샷이 찍히는지 본다.
 * 다른 여정과 E2E 는 <all_urls> 로 돌아 이 흐름이 깨져도 통과한다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/permission.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname.slice(1);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="ko"><title>권한 앱</title><body style="font:16px system-ui;margin:40px"><h1>${name}</h1><button id="target" style="padding:12px 20px;color:#fff;border:0;background:#2456d6">${name} 저장</button></body></html>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const h = await launch({ name: 'permission', url: `http://localhost:${port}`, start: '/orders', activeTab: true });
const c = checker(h.log);
const { app, panel } = h;
const md = (n) => `.pinproof/items/${String(n).padStart(3, '0')}.md`;
const assets = async () => (await h.readOpfs('.pinproof/items/assets/')) ?? '';
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await panel.waitForTimeout(100)) if (await fn()) return true;
  return false;
};
const pick = async (path, note) => {
  await app.goto(`${h.base}/${path}`);
  await h.toolbar.element.click();
  await app.locator('#target').click({ position: { x: 4, y: 4 } });
  await h.confirmPopover(note);
  await app.keyboard.press('Escape');
  await app.waitForTimeout(700);
};

try {
  await h.connect();
  await pick('intro', '누르기 전');
  c.check((await h.waitOpfs(md(1))) !== null && !(await assets()).includes('001.png'), '아이콘을 누르기 전에는 스크린샷 없이 담김');

  c.check(await h.pressIcon(), '아이콘을 누르면 실제 사이드 패널이 열림');
  for (const [i, path] of ['orders', 'members', 'stock'].entries()) {
    await pick(path, `누른 뒤 ${path}`);
    c.check(await until(async () => (await assets()).includes(`00${i + 2}.png`)), `아이콘을 누른 뒤 스크린샷이 함께 담김: /${path}`);
  }


  // 다른 주소에 다녀오면 Chrome 이 권한을 거둔다. 다시 누르면 다시 찍힌다.
  // 담은 적 있는 화면의 같은 요소는 새로 담기지 않고 메모 수정으로 열리므로 화면마다 새 경로를 쓴다
  await app.goto(`http://127.0.0.1:${port}/away`);
  await pick('returned', '다녀온 뒤');
  c.check((await h.waitOpfs(md(5))) !== null && !(await assets()).includes('005.png'), '다른 주소에 다녀오면 스크린샷 없이 담김');
  await h.pressIcon();
  await pick('pressed-again', '다시 누른 뒤');
  c.check(await until(async () => (await assets()).includes('006.png')), '아이콘을 다시 누르면 스크린샷이 함께 담김');
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
  server.closeAllConnections();
  server.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;
