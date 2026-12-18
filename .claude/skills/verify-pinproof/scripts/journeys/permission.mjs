/**
 * 권한 여정: 사용자가 Chrome 의 사이트 액세스를 "클릭 시"로 줄인 경우(<all_urls> 없음, activeTab 만) 아이콘을 눌러야 스크린샷과 검수 촬영이 되는지 본다.
 * 기본 빌드와 다른 여정 · E2E 는 <all_urls> 로 돌아 이 흐름이 깨져도 통과한다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/permission.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

let fixed = false;
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname.slice(1);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="ko"><title>권한 앱</title><body style="font:16px system-ui;margin:40px"><h1>${name}</h1><button id="target" style="padding:12px 20px;color:#fff;border:0;background:${fixed ? '#1b7f4b' : '#2456d6'}">${name} 저장</button></body></html>`);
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
const begin = (name) => panel.getByRole('button', { name }).click();
const said = (text) => until(async () => (await h.notices()).some((n) => n.includes(text)), 20000);

try {
  await h.connect();
  await pick('intro', '누르기 전');
  c.check((await h.waitOpfs(md(1))) !== null && !(await assets()).includes('001.png'), '아이콘을 누르기 전에는 스크린샷 없이 담김');

  c.check(await h.pressIcon(), '아이콘을 누르면 실제 사이드 패널이 열림');
  for (const [i, path] of ['orders', 'members', 'stock'].entries()) {
    await pick(path, `누른 뒤 ${path}`);
    c.check(await until(async () => (await assets()).includes(`00${i + 2}.png`)), `아이콘을 누른 뒤 스크린샷이 함께 담김: /${path}`);
  }

  fixed = true;
  const home = `${h.base}/orders?from=home`;
  await app.goto(home);
  for (const n of [2, 3, 4]) await h.writeOpfs(md(n), `${(await h.readOpfs(md(n))).replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n- 원인: 확인용\n`);
  await panel.getByRole('button', { name: '검수 시작' }).waitFor({ timeout: 10000 });

  // 찍는 동안 다른 탭으로 옮긴다
  await begin('검수 시작');
  await panel.locator('.review-strip .shot').nth(0).waitFor({ timeout: 20000 });
  const other = await h.ctx.newPage();
  await other.bringToFront();
  c.check(await said('앱 탭이 보이지 않아 촬영을 멈췄습니다'), `다른 탭으로 옮기면 멈춘 이유가 보임: ${(await h.notices()).at(-1)}`);
  await h.snap('left-tab');
  await other.close();
  await app.bringToFront();
  c.check(await until(() => app.url() === home), `앱 탭이 원래 주소로 돌아옴: ${app.url()}`);

  // 남은 항목을 이어서 찍는다
  const opened = h.ctx.waitForEvent('page', { timeout: 60000 });
  await begin(/^남은 \d+건 찍기$/);
  const review = await opened;
  const shots = await assets();
  c.check([2, 3, 4].every((n) => shots.includes(`00${n}-after.png`)), `세 페이지의 수정 후 화면을 모두 찍음: ${shots}`);
  await review.setViewportSize({ width: 1440, height: 900 });
  await review.locator('.stub').first().waitFor();
  await review.waitForTimeout(500);
  await review.screenshot({ path: `${h.evidence}/review.png` });
  c.check((await review.locator('.stub').count()) === 3, '검수 탭에 세 항목이 보임');

  // 폴더 권한이 풀린 상태(대역: OPFS 는 늘 허용이라 허락 여부를 묻는 함수만 바꾼다)
  await review.addInitScript(() => {
    let state = 'prompt';
    FileSystemHandle.prototype.queryPermission = async () => state;
    FileSystemHandle.prototype.requestPermission = async () => (state = 'granted');
  });
  await review.reload();
  const allow = review.getByRole('button', { name: '폴더 사용 허락' });
  await allow.waitFor({ timeout: 10000 });
  await review.screenshot({ path: `${h.evidence}/review-locked.png` });
  await allow.click();
  c.check(await until(async () => (await review.locator('.stub').count()) === 3), '폴더 사용을 허락하면 검수할 항목을 다시 불러옴');
  await review.close();

  // 다른 주소에 다녀오면 Chrome 이 권한을 거둔다
  await app.goto(`http://127.0.0.1:${port}/away`);
  await app.goto(home);
  await h.writeOpfs(md(1), `${(await h.readOpfs(md(1))).replace('status: 대기', 'status: 완료')}\n`);
  await h.writeOpfs(md(2), `${await h.readOpfs(md(2))}- 추가: 다시 처리함\n`);
  await begin(/^남은 \d+건 찍기$/);
  c.check(await said('이 탭을 찍을 권한이 없습니다'), `권한이 없으면 누를 것을 알림: ${(await h.notices()).at(-1)}`);
  c.check(app.url() === home, '권한이 없으면 페이지를 옮기지 않음');
  await h.snap('no-permission');
  await h.pressIcon();
  const again = h.ctx.waitForEvent('page', { timeout: 60000 });
  await begin(/^남은 \d+건 찍기$/);
  c.check(!!(await again), '아이콘을 한 번 누르면 이어서 찍음');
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
