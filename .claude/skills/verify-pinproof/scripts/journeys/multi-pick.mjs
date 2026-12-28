/**
 * 여러 요소를 메모 하나로 담는 여정: Shift 를 누른 채 고르고 빼기 → 떼면 팝오버 → md · 스크린샷 · 마커 → 다시 고르기 · 이동 · 검수 비교.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/multi-pick.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

let fixed = false;
const page = () => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>여러 요소 앱</title><style>
*{box-sizing:border-box}body{font:14px/1.6 system-ui,sans-serif;margin:0;height:2400px}
.card{position:absolute;top:120px;width:200px;height:90px;padding:12px;border:1px solid #ccd}
#a{left:60px}#b{left:300px;padding:${fixed ? 12 : 20}px}#c{left:540px}#far{position:absolute;top:1500px;left:60px;margin:0}
#outer{position:absolute;top:300px;left:60px;width:240px}#inner{height:40px;background:#eef}</style>
<body><div class="card" id="a">하나</div><div class="card" id="b">둘</div>${fixed ? '' : '<div class="card" id="c">셋</div>'}
<div id="outer"><div id="inner">안쪽</div></div><p id="far">멀리 있는 글</p>
<script>window.clicks = 0; addEventListener('click', (e) => { if (e.target.localName !== 'pinproof-overlay') window.clicks++; });</script></body></html>`;
const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const h = await launch({ name: 'multi-pick', url: `http://localhost:${server.address().port}`, start: '/' });
const c = checker(h.log);
const { app, panel } = h;
const md = (n) => `.pinproof/items/00${n}.md`;
const nums = () => app.locator('pinproof-overlay .pick-num:visible').allInnerTexts();
const hint = app.locator('pinproof-overlay .guide .hint').first();
const name = h.popover.locator('.p-name');
const pick = async (...ids) => {
  await app.keyboard.down('Shift');
  for (const id of ids) await app.click(`#${id}`, { position: { x: 4, y: 4 } });
};

try {
  await h.connect();
  await h.toolbar.element.click();
  await pick('a', 'b', 'c');
  c.check((await nums()).join() === '1,2,3', 'Shift 를 누른 채 고르면 번호가 붙음');
  c.check((await hint.innerText()).includes('3개 고름'), '안내 띠에 고른 수가 보임');
  c.check(!(await h.popover.isVisible()), 'Shift 를 누르는 동안에는 팝오버가 뜨지 않음');
  await h.snap('picking');
  await app.click('#a', { position: { x: 4, y: 4 } });
  c.check((await nums()).join() === '1,2', '다시 누르면 빠지고 번호가 당겨짐');
  await app.click('#a', { position: { x: 4, y: 4 } });
  await app.keyboard.up('Shift');
  await h.popover.waitFor();
  c.check((await name.innerText()) === '요소 3개', 'Shift 를 떼면 팝오버 하나가 뜸');
  c.check((await nums()).join() === '1,2,3', '팝오버가 떠 있는 동안에도 번호가 보임');
  const covered = await app.locator('pinproof-overlay').evaluate((host) => {
    const p = host.shadowRoot.querySelector('.pin.temp').getBoundingClientRect();
    return [...host.shadowRoot.querySelectorAll('.pick-num')].some((n) => {
      const r = n.getBoundingClientRect();
      return r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top;
    });
  });
  c.check(!covered, '항목 마커가 요소 번호를 가리지 않음');
  await app.waitForTimeout(500);
  await h.snap('popover');
  await h.confirmPopover('1번 여백을 2번처럼');
  const text = await h.waitOpfs(md(1), (t) => t.includes('1번 여백을 2번처럼'));
  c.check(/함께 고른 요소: 3개/.test(text) && ['#b', '#c', '#a'].every((s) => text.includes(`- selector: \`${s}\``)), 'md 하나에 요소마다 selector 가 남음');
  c.check(text.indexOf('`#b`') < text.indexOf('### 요소 2') && text.indexOf('### 요소 2') < text.indexOf('`#c`'), '고른 순서대로 적힘');
  c.check((text.match(/^- 스타일: /gm) ?? []).length === 3 && (text.match(/^- 스크린샷: /gm) ?? []).length === 1, '스타일은 요소마다, 스크린샷은 한 장');
  c.check((await h.pins()).join() === '1', '마커는 하나');
  c.check((await nums()).length === 0, '담고 나면 번호가 사라짐');
  c.check((await app.evaluate(() => window.clicks)) === 0, '고르는 클릭이 페이지에 닿지 않음');

  await pick('a', 'c', 'b');
  await app.keyboard.up('Shift');
  await h.popover.waitFor();
  c.check((await h.popover.getAttribute('aria-label')).includes('편집'), '순서가 달라도 같은 요소들이면 담은 항목의 편집이 열림');
  c.check((await nums()).length === 3, '편집할 때도 함께 고른 요소가 모두 보임');
  await app.keyboard.press('Escape');

  await pick('a', 'b');
  await app.keyboard.press('Escape');
  c.check((await nums()).length === 0 && (await hint.innerText()).includes('클릭해서 담기'), '고르는 중 Esc 는 고른 것만 비움');
  await app.keyboard.up('Shift');
  await app.waitForTimeout(300);
  c.check(!(await h.popover.isVisible()), '비운 뒤 Shift 를 떼도 팝오버가 없음');

  await pick('a');
  await app.keyboard.up('Shift');
  await h.popover.waitFor();
  c.check((await name.innerText()).startsWith('<div>'), '하나만 고르면 요소 하나를 담는 것과 같음');
  await app.keyboard.press('Escape');

  // 키보드: 안쪽을 고르고 부모로 올라가 함께 고른다. 모서리가 같아도 번호가 겹치지 않아야 한다
  await app.hover('#inner');
  await app.keyboard.down('Shift');
  await app.keyboard.press('Enter');
  await app.keyboard.press('ArrowUp');
  await app.keyboard.press('Enter');
  const spots = await app.locator('pinproof-overlay .pick-num:visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
  c.check(spots.length === 2 && Math.abs(spots[0] - spots[1]) >= 16, '키보드로도 고르고, 겹친 요소의 번호가 나란히 보임');
  await app.keyboard.press('Escape');
  await app.keyboard.up('Shift');

  // 화면 밖 요소
  await pick('b');
  await app.mouse.wheel(0, 1300);
  await app.waitForTimeout(400);
  await app.click('#far');
  await app.keyboard.up('Shift');
  await h.popover.waitFor();
  const card = await h.popover.boundingBox();
  c.check(card.y >= 0 && card.y + card.height <= 800, '팝오버는 보이는 요소 곁에 뜸');
  await h.snap('offscreen');
  await h.confirmPopover('떨어진 둘');
  const far = await h.waitOpfs(md(2), (t) => t.includes('떨어진 둘'));
  c.check(far.includes('- 스크린샷에 없는 요소: 1 (담을 때 화면 밖)'), '화면 밖 요소는 스크린샷에 없다고 적힘');
  await app.keyboard.press('Escape');

  // 패널
  await panel.bringToFront();
  const row = panel.locator('.ev', { hasText: '1번 여백을' }).first();
  await row.locator('.ev-line, button').first().click();
  await panel.locator('.target-sel').first().waitFor();
  c.check((await panel.locator('.target-name').count()) === 3 && (await panel.locator('.target-sel').count()) === 3, '패널에 고른 요소가 모두 보임');
  await h.snap('panel');
  // 줄을 펼칠 때도 반짝이므로 그것이 끝난 뒤에 센다
  const pulses = app.locator('pinproof-overlay .pulse');
  await pulses.first().waitFor({ state: 'attached' });
  await app.waitForFunction(() => !document.querySelector('pinproof-overlay').shadowRoot.querySelector('.pulse'));
  await panel.getByRole('button', { name: '페이지 이동' }).click();
  await pulses.first().waitFor({ state: 'attached' });
  const flashed = await pulses.count();
  h.log(`반짝인 요소 ${flashed}개`);
  c.check(flashed === 3, '페이지 이동하면 고른 요소를 모두 반짝임');

  // 검수: 둘은 여백이 바뀌고 셋은 없어졌다
  fixed = true;
  await h.writeOpfs(md(1), `${(await h.readOpfs(md(1))).replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n- 원인: 확인용\n`);
  const ticket = panel.locator('.review-ticket');
  await ticket.locator('.review-strip').waitFor({ timeout: 8000 });
  await ticket.getByRole('button', { name: '페이지로 이동' }).click();
  await panel.bringToFront();
  const diff = ticket.locator('.review-diff');
  await diff.waitFor({ timeout: 15000 });
  const got = (await diff.innerText()).replace(/\s+/g, ' ');
  h.log(got);
  c.check(got.includes('요소 1 padding 20px → 12px') && /비교하지 않은 요소: 2(?!,)/.test(got), '검수에서 어느 요소가 달라졌고 없어졌는지 보임');
  await h.snap('review');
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
