/**
 * 검수의 스타일 전후 비교 여정: 담기 → 앱이 고쳐짐 → [페이지로 이동] → 달라진 값만 패널에 보임.
 * 그대로인 항목, 늦게 그려지는 요소, 마우스를 올린 차이, 화면 폭이 다른 경우, 요소가 없어진 경우를 함께 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/review-style.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

let fixed = false;
const page = () => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>비교 앱</title><style>
*{box-sizing:border-box}body{font:14px/1.6 system-ui,sans-serif;margin:0;padding:24px}
.row{display:flex;gap:${fixed ? 24 : 16}px}.card{padding:${fixed ? '20px' : '12px 16px'};border:1px solid #ccd;width:200px}
.save{margin-top:20px;padding:12px;border:0;background:rgb(10, 20, 30);color:#fff;&:hover{@media all{background:rgb(1, 2, 3)}}}
</style><body><div class="row"><div class="card" id="card">카드</div><div class="card">둘째</div></div>
<button class="save" id="save">저장</button><p id="same">그대로인 글</p><div id="late-box"></div>${fixed ? '' : '<p id="gone">없어질 글</p>'}
<script>setTimeout(() => { document.getElementById('late-box').innerHTML = '<p id="late" style="padding:${fixed ? 9 : 5}px">늦게 그린 글</p>'; }, ${fixed ? 1500 : 0});</script></body></html>`;
const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const h = await launch({ name: 'review-style', url: `http://localhost:${server.address().port}`, start: '/' });
const c = checker(h.log);
const { app, panel } = h;
const md = (n) => `.pinproof/items/00${n}.md`;
const ticket = panel.locator('.review-ticket');
const diff = ticket.locator('.review-diff');
const targets = ['card', 'save', 'same', 'late', 'gone'];
const compare = async (n) => {
  await ticket.locator('.review-strip button', { hasText: `00${n}` }).click();
  await ticket.locator('.review-note', { hasText: targets[n - 1] }).waitFor();
  c.check((await diff.count()) === 0, `#${n} 이동하기 전에는 비교가 없음`);
  await ticket.getByRole('button', { name: '페이지로 이동' }).click();
  await panel.bringToFront();
  await diff.waitFor({ timeout: 12000 });
  const text = (await diff.innerText()).replace(/\s+/g, ' ');
  h.log(`#${n} ${text}`);
  return text;
};

try {
  await h.connect();
  await h.toolbar.element.click();
  for (const [i, id] of targets.entries()) {
    await app.locator(`#${id}`).click({ position: { x: 4, y: 4 } });
    await h.confirmPopover(id);
    c.check((await h.waitOpfs(md(i + 1), (t) => t.includes(`note: "${id}"`))) !== null, `#${i + 1} 담음: ${id}`);
    await app.waitForTimeout(600);
  }
  await app.keyboard.press('Escape');
  await app.mouse.move(600, 500);
  fixed = true;
  for (let n = 1; n <= targets.length; n++) {
    await h.writeOpfs(md(n), `${(await h.readOpfs(md(n))).replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n- 원인: 확인용\n`);
  }
  await ticket.locator('.review-strip').waitFor({ timeout: 8000 });

  const card = await compare(1);
  c.check(card.includes('padding 12px 16px → 20px') && card.includes('부모 gap 16px → 24px'), '달라진 여백과 부모 간격이 보임');
  c.check(card.includes('오른쪽 간격 16px → 24px'), '화면에서 잰 간격의 변화도 보임');
  c.check(!/color|font|display|화면 폭/.test(card), '그대로인 값은 보이지 않음');
  await h.snap('changed');
  const save = await compare(2);
  c.check(/background-color rgb\(1, 2, 3\) → rgb\(10, 20, 30\) hover\?/.test(save), '마우스를 올린 차이는 고친 것과 구별해 보임');
  c.check((await compare(3)).includes('그대로'), '달라진 값이 없으면 그대로라고 보임');
  c.check((await compare(4)).includes('padding 5px → 9px'), '늦게 그려지는 요소도 기다려 비교함');
  c.check((await compare(5)).includes('찾지 못해'), '요소가 없어졌으면 비교하지 않았다고 보임');

  const size = app.viewportSize() ?? (await app.evaluate(() => ({ width: innerWidth, height: innerHeight })));
  await app.setViewportSize({ width: size.width - 200, height: size.height });
  const narrow = await compare(1);
  c.check(narrow.includes(`화면 폭이 ${size.width}px → ${size.width - 200}px`), '화면 폭이 다르면 그 사실이 보임');
  await h.snap('narrow');
  const text = await h.readOpfs(md(1));
  c.check(/^status: 완료$/m.test(text) && text.endsWith('- 원인: 확인용\n'), '비교는 항목 파일을 바꾸지 않음');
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
