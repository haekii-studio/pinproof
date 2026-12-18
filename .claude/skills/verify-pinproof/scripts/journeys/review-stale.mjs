/**
 * 검수 여정(수정 전 코드): 고친 코드가 연결한 폴더와 다른 브랜치 · 워크트리에 있으면 [검수 시작] 확인 창이 그 곳을 알리고,
 * 앱 탭이 고치기 전 코드를 띄운 채 찍어 모두 그대로면 검수 탭을 열지 않고 알린다. 고친 코드를 띄운 뒤 다시 찍으면 검수 탭이 열린다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/review-stale.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

let fixed = false;
const page = () =>
  `<!doctype html><html lang="ko"><meta charset="utf-8"><title>검수 앱</title><style>body{font:14px system-ui;margin:24px}.card{border:1px solid #ccd;padding:16px;width:300px;margin:12px 0}</style><body>
  <div class="card" id="a" style="${fixed ? 'padding:28px' : ''}">카드 간격</div>
  <button id="b" style="${fixed ? 'background:#1b7f4b;color:#fff' : ''}">주문 확정</button></body></html>`;
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const h = await launch({ name: 'review-stale', url: `http://localhost:${server.address().port}`, start: '/orders' });
const c = checker(h.log);
const { app, panel } = h;
const md = (n) => `.pinproof/items/${String(n).padStart(3, '0')}.md`;
const until = async (fn, tries = 100) => {
  for (let i = 0; i < tries; i++) {
    if (await fn()) return true;
    await panel.waitForTimeout(150);
  }
  return false;
};
const said = async () => (await panel.locator('.notice').allTextContents()).join(' / ');

try {
  await h.connect();
  let count = 0;
  for (const [selector, note] of [['#a', '카드 간격이 좁음'], ['#b', '버튼 색']]) {
    await app.keyboard.press('Escape');
    await h.toolbar.element.click();
    await app.locator(selector).click({ position: { x: 4, y: 4 } });
    await h.confirmPopover(note);
    await app.waitForTimeout(600);
    count++;
    c.check((await h.waitOpfs(md(count), (t) => t.includes(note))) !== null, `#${count} 담음: ${note}`);
  }
  await app.keyboard.press('Escape');

  // 에이전트가 다른 워크트리에서 고쳤다고 적는다. 연결한 폴더는 main 을 꺼내 두었다
  await h.writeOpfs('.git/HEAD', 'ref: refs/heads/main\n');
  await h.writeOpfs('.git/refs/heads/main', `${'a'.repeat(40)}\n`);
  for (let n = 1; n <= count; n++) {
    const text = await h.readOpfs(md(n));
    await h.writeOpfs(
      md(n),
      `${text.replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n### 2026-12-18 10:00\n- 원인: 확인용 ${n}\n- 수정 위치: fix/card-gap · 커밋 전 · /work/.claude/worktrees/card-gap\n`,
    );
  }
  const start = panel.getByRole('button', { name: '검수 시작' });
  await start.waitFor({ timeout: 10000 });

  // 확인 창이 고친 코드의 자리를 알리고, 취소하면 아무것도 찍지 않는다
  h.dialogs.answer = false;
  await start.click();
  await panel.waitForTimeout(800);
  const asked = h.dialogs.messages.at(-1) ?? '';
  h.log(`확인 창: ${asked.replace(/\n/g, ' ⏎ ')}`);
  c.check(/연결한 폴더\(main\)와 다른 곳/.test(asked) && asked.includes('#001 fix/card-gap · /work/.claude/worktrees/card-gap') && asked.includes('#002'), '확인 창이 다른 워크트리의 브랜치와 폴더를 알림');
  c.check(!(await h.readOpfs('.pinproof/items/assets/')).includes('-after'), '취소하면 찍지 않음');

  // 고치기 전 코드를 띄운 채 찍으면 검수 탭을 열지 않고 알린다
  h.dialogs.answer = true;
  const pages = h.ctx.pages().length;
  await start.click();
  c.check(await until(async () => (await said()).includes('모두 수정 전과 같습니다')), `모두 그대로면 알림: ${await said()}`);
  await panel.waitForTimeout(800);
  c.check(h.ctx.pages().length === pages, '모두 그대로면 검수 탭을 열지 않음');
  await h.snap('stale');

  // 고친 코드를 띄우고 다시 찍으면 검수 탭이 열린다
  fixed = true;
  const opened = h.ctx.waitForEvent('page', { timeout: 60000 });
  await panel.getByRole('button', { name: '화면 다시 찍기' }).click();
  const tab = await opened;
  c.check(tab.url().includes('review.html'), `고친 코드로 다시 찍으면 검수 탭이 열림: ${tab.url()}`);

  // 같은 브랜치 · 메인 워크트리에서 고쳤으면 확인 창에 자리 안내가 없다
  for (let n = 1; n <= count; n++) {
    const text = await h.readOpfs(md(n));
    await h.writeOpfs(md(n), text.replace(/- 수정 위치: .*/, '- 수정 위치: main · 커밋 전 · 메인 워크트리').replace('확인용', '다시 확인용'));
  }
  await panel.bringToFront();
  h.dialogs.answer = false;
  const again = panel.getByRole('button', { name: '검수 시작' });
  await again.waitFor({ timeout: 10000 });
  await again.click();
  await panel.waitForTimeout(800);
  c.check(!/다른 곳에 있습니다/.test(h.dialogs.messages.at(-1) ?? ''), '같은 브랜치 · 메인 워크트리면 자리 안내 없음');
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
