/**
 * 검수 여정: 담기 → 에이전트가 고침(앱이 바뀌고 status: 완료) → [검수 시작] → 자리별 촬영 결과 → 검수 탭에서 승인 · 반려 · 되돌리기.
 * fixture 대신 "고치기 전 · 후"를 바꿀 수 있는 앱을 직접 띄운다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/review.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

let fixed = false;
const css = `*{box-sizing:border-box}body{font:14px/1.6 system-ui,sans-serif;margin:0;color:#223}header{position:sticky;top:0;background:#fff;border-bottom:1px solid #ccd;padding:12px 24px;z-index:1}
main{padding:24px}.card{border:1px solid #ccd;border-radius:8px;padding:16.3px;width:300.5px;margin:14.7px 0}.gap{height:900px}button{padding:8px 14px;border:0;border-radius:6px;background:#2456d6;color:#fff}table{border-collapse:collapse}td{border:1px solid #ccd;padding:6px 14px}`;
const page = (body, script = '') => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>검수 앱</title><style>${css}</style><body><header>주문 관리</header><main>${body}</main><script>${script}</script></body></html>`;
const orders = () =>
  page(`
  <div class="card" id="top-card">오늘 주문 12건</div>
  <div class="gap"></div>
  <div class="card" id="same-card"><strong>이번 주 매출</strong><p>1,284,000원</p></div>
  <p id="same-text">배송이 시작되면 알림을 보내 드립니다. 주소는 배송 전까지 바꿀 수 있습니다.</p>
  <div style="display:flex;gap:12px" id="region"><div class="card" id="r1">대기 3건</div><div class="card" id="r2">완료 9건</div></div>
  <div class="card" id="clip" style="height:160px">환불 요청 2건</div>
  <div style="height:60px"></div>
  <div class="card" id="near" style="margin-bottom:4px">바로 아래 버튼만 바뀜</div>
  <button id="color-btn" style="${fixed ? 'background:#1b7f4b' : ''}">주문 확정</button>
  <p id="copy">지금 ${fixed ? '무료로 시작하기' : '무료로 시작 하기'}를 누르세요.</p>
  ${fixed ? '' : '<div class="card" id="gone">곧 없어질 안내</div>'}
  <div class="gap"></div>`);
const slow = () => page('<div id="list">불러오는 중</div>', `setTimeout(()=>fetch('/api/rows').then(r=>r.json()).then(d=>{document.getElementById('list').innerHTML='<table id="rows">'+d.map(n=>'<tr><td>'+n+'</td></tr>').join('')+'</table>'}),300)`);
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const send = (type, body) => (res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }), res.end(body));
  if (pathname === '/api/rows') return setTimeout(() => send('application/json', '["사과","배","감"]'), 1500);
  if (pathname === '/slow') return send('text/html', slow());
  if (pathname === '/members' && fixed) return res.writeHead(302, { location: '/login' }), res.end();
  if (pathname === '/members') return send('text/html', page('<div class="card" id="member">홍길동</div>'));
  if (pathname === '/login') return send('text/html', page('<h1>로그인</h1>'));
  send('text/html', orders());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const h = await launch({ name: 'review', url: `http://localhost:${server.address().port}`, start: '/orders' });
const c = checker(h.log);
const { app, panel } = h;
let reviewTab = null;
const errors = [];
const md = (n) => `.pinproof/items/${String(n).padStart(3, '0')}.md`;
let count = 0;
const stored = async (note) => {
  await h.confirmPopover(note);
  // Chrome 은 화면을 1초에 두 번까지만 찍는다. 더 빨리 담으면 수정 전 스크린샷이 빠진다
  await app.waitForTimeout(600);
  count++;
  c.check((await h.waitOpfs(md(count), (t) => t.includes(note))) !== null, `#${count} 담음: ${note}`);
};
const stopPicking = () => app.keyboard.press('Escape');
/** 담기 모드가 켜져 있으면 안내가 버튼을 가리므로 먼저 끈다 */
const mode = async (name) => {
  await stopPicking();
  await h.toolbar[name].click();
};
const pick = async (selector, note) => {
  await mode('element');
  await app.locator(selector).click({ position: { x: 4, y: 4 } });
  await stored(note);
};
const center = (selector) => app.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'center' }));
/** 글자를 끌어서 고른다 */
const select = async (selector, from, to) => {
  await mode('text');
  const at = await app.locator(selector).evaluate((el, [from, to]) => {
    const r = document.createRange();
    r.setStart(el.firstChild, from);
    r.setEnd(el.firstChild, to);
    const b = r.getBoundingClientRect();
    return { x1: b.left, x2: b.right, y: b.top + b.height / 2 };
  }, [from, to]);
  await app.mouse.move(at.x1 + 0.5, at.y);
  await app.mouse.down();
  await app.mouse.move(at.x2, at.y, { steps: 6 });
  await app.mouse.up();
};

try {
  await h.connect();
  await pick('#top-card', '맨 위 카드');
  await app.evaluate(() => scrollTo(0, 620));
  await pick('#same-card', '그대로인 카드');
  await stopPicking();
  await center('#same-text');
  await select('#same-text', 5, 12);
  await stored('그대로인 글자');
  await mode('region');
  const box = await app.locator('#region').boundingBox();
  await app.mouse.move(box.x - 6, box.y - 6);
  await app.mouse.down();
  await app.mouse.move(box.x + 640, box.y + box.height + 6, { steps: 5 });
  await app.mouse.up();
  await stored('그대로인 영역');
  await stopPicking();
  await pick('#color-btn', '색이 바뀌는 버튼');
  await stopPicking();
  await select('#copy', 3, 12);
  await stored('띄어쓰기');
  await stopPicking();
  await pick('#gone', '없어지는 카드');
  await stopPicking();
  // 위쪽이 창 밖으로 잘린 채 담는다
  await app.locator('#clip').evaluate((el) => scrollTo(0, scrollY + el.getBoundingClientRect().top + 30));
  await mode('element');
  await app.mouse.click(60, 100);
  await stored('잘린 카드');
  await app.goto(`${h.base}/slow`);
  await app.locator('#rows').waitFor();
  await pick('#rows', '늦게 뜨는 표');
  await app.goto(`${h.base}/members`);
  await pick('#member', '로그인이 필요한 화면');
  await app.goto(`${h.base}/slow`);
  await app.locator('#rows').waitFor();
  await stopPicking();
  await h.panel.evaluate(() => {
    const d = new DataTransfer();
    d.setData('text/plain', '다시 찍을 자리가 없는 붙여넣기');
    document.querySelector('.paste-zone').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  count++;
  c.check((await h.waitOpfs(md(count))) !== null, `#${count} 담음: 붙여넣기`);
  await app.goto(`${h.base}/orders#같은화면`);
  await center('#same-card');
  await pick('#same-card', '해시만 다른 주소');
  await stopPicking();
  await center('#near');
  await pick('#near', '옆만 바뀌는 카드');
  await stopPicking();

  fixed = true;
  const home = `${h.base}/orders?from=home`;
  await app.goto(home);
  for (let n = 1; n <= count; n++) {
    const text = await h.readOpfs(md(n));
    await h.writeOpfs(md(n), `${text.replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n- 원인: 확인용 ${n}\n- 수정: \`src/orders.tsx\`\n`);
  }
  await panel.waitForTimeout(5500); // 5초 주기 갱신
  c.check((await h.readOpfs('.pinproof/items/archive/')) === null, '완료로 바꿔도 자동으로 보관하지 않음');
  await h.snap('before-run');

  const text = async (id, archived = false) => h.readOpfs(archived ? md(id).replace('items/', 'items/archive/') : md(id));
  const until = async (fn) => {
    for (let i = 0; i < 40; i++) {
      if (await fn()) return true;
      await panel.waitForTimeout(100);
    }
    return false;
  };
  // 창 폭이 다른 때에 담은 항목
  await h.writeOpfs(md(12), (await text(12)).replace(/^- 화면 폭: \d+px$/m, '- 화면 폭: 1024px'));
  // 시작 안내에서 취소하면 아무것도 바뀌지 않는다
  const homeUrl = h.app.url();
  h.dialogs.answer = false;
  await panel.getByRole('button', { name: '검수 시작' }).click();
  await panel.waitForTimeout(800);
  h.dialogs.answer = true;
  c.check(/입력하던 내용은 사라질 수 있습니다/.test(h.dialogs.messages.at(-1)), '시작하기 전에 탭 이동과 입력 내용이 사라질 수 있다고 안내');
  c.check(h.app.url() === homeUrl && (await panel.getByRole('button', { name: '검수 시작' }).isEnabled()) && !(await h.readOpfs('.pinproof/items/assets/')).includes('-after'), '취소하면 탭도 파일도 그대로');
  // 중지했다가 남은 항목부터 잇는다
  await panel.getByRole('button', { name: '검수 시작' }).click();
  await panel.locator('.review-strip .shot').nth(1).waitFor({ timeout: 60000 });
  await panel.getByRole('button', { name: '중지' }).click();
  const resume = panel.getByRole('button', { name: /^남은 \d+건 찍기$/ });
  await resume.waitFor({ timeout: 30000 });
  const restLabel = await resume.textContent();
  c.check(Number(restLabel.match(/\d+/)[0]) < 12, `중지하면 찍은 것은 남고 나머지만 셈: ${restLabel}`);
  c.check(await until(async () => h.app.url() === homeUrl), `중지해도 앱 탭이 원래 주소로 돌아옴: ${h.app.url()}`);

  const opened = h.ctx.waitForEvent('page', { timeout: 120000 });
  const began = Date.now();
  await resume.click();
  await panel.locator('.review-strip .shot').nth(3).waitFor({ timeout: 60000 });
  await panel.screenshot({ path: `${h.evidence}/panel-running.png` });
  reviewTab = await opened;
  h.log(`촬영에 걸린 시간 ${((Date.now() - began) / 1000).toFixed(1)}초 · 검수 탭 ${reviewTab.url()}`);
  const shots = await panel.evaluate(async (origin) => {
    const db = await new Promise((r) => (indexedDB.open('pinproof').onsuccess = (e) => r(e.target.result)));
    return new Promise((r) => (db.transaction('state').objectStore('state').get(`review:${origin}`).onsuccess = (e) => r(e.target.result)));
  }, h.base);
  for (const [id, s] of Object.entries(shots)) h.log(`#${id} ${s.state} ${s.reason ?? ''} ${s.text ?? ''} ${s.width ?? ''}`);
  const want = { 1: 'same', 2: 'same', 3: 'same', 4: 'same', 5: 'changed', 6: 'changed', 7: 'check', 8: 'same', 9: 'same', 10: 'check', 11: 'check', 12: 'same', 13: 'check' };
  for (const [id, state] of Object.entries(want)) c.check(shots[id]?.state === state, `#${id} 촬영 결과 ${state}`);
  c.check(shots[6]?.text === '무료로 시작하기', '고친 글자를 다시 찾음');
  const assets = (await h.readOpfs('.pinproof/items/assets/')).split(',');
  c.check(assets.filter((n) => n.endsWith('-after.png')).join() === [1, 2, 3, 4, 5, 6, 8, 9, 12, 13].map((n) => `${String(n).padStart(3, '0')}-after.png`).join(), `다시 찍은 화면 저장: ${assets.join(' ')}`);
  await app.waitForURL(home, { timeout: 5000 }).catch(() => {});
  c.check(app.url() === home, `앱 탭이 원래 주소로 돌아옴: ${app.url()}`);

  // ---------- 검수 탭 ----------
  reviewTab.on('pageerror', (e) => errors.push(String(e)));
  reviewTab.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await reviewTab.setViewportSize({ width: 1440, height: 900 });
  await reviewTab.locator('.review').waitFor();
  const now = () => reviewTab.locator('.judge .no').textContent();
  const said = () => reviewTab.locator('.said').textContent();
  const at = (id) => reviewTab.locator('.stub', { hasText: String(id).padStart(3, '0') });
  const go = async (id) => {
    await at(id).click();
    await reviewTab.mouse.move(700, 5);
    await reviewTab.locator('.judge .no', { hasText: `#${String(id).padStart(3, '0')}` }).waitFor();
    await reviewTab.waitForTimeout(250);
  };
  const shot = (name) => reviewTab.screenshot({ path: `${h.evidence}/review-${name}.png` });
  const order = (await reviewTab.locator('.stub').allTextContents()).map(Number);
  c.check(order.join() === '1,2,3,4,8,9,12,7,10,11,13,5,6', `변화 없음, 직접 확인, 바뀜 순서: ${order}`);
  c.check((await now()) === '#001', `맨 앞 항목부터 보임: ${await now()}`);
  for (const id of [1, 4, 5, 6, 7, 9, 10, 11, 13]) {
    await go(id);
    await shot(`1440-${id}`);
  }
  // 겹쳐 보기
  await go(5);
  await reviewTab.keyboard.down('Space');
  c.check(await reviewTab.locator('.over').isVisible(), 'Space 를 누르는 동안 수정 전 화면이 보임');
  await shot('1440-peek');
  await reviewTab.keyboard.up('Space');
  c.check(await reviewTab.locator('.under').isVisible() && !(await reviewTab.locator('.over').isVisible()), 'Space 를 떼면 수정 후 화면으로 돌아옴');
  await at(5).hover();
  await shot('1440-tip');
  await reviewTab.mouse.move(700, 5);
  await reviewTab.locator('.record-line').click();
  await shot('1440-record');
  await reviewTab.locator('.record-line').click();
  await go(6);
  c.check((await reviewTab.locator('.phrase').allTextContents()).join(' → ') === '무료로 시작 하기 → 무료로 시작하기', '문구 항목은 전후 문구가 보임');
  // 좁은 폭과 다크
  for (const [width, height] of [[1080, 720], [720, 800]]) {
    await reviewTab.setViewportSize({ width, height });
    for (const id of [5, 6, 11]) {
      await go(id);
      await shot(`${width}-${id}`);
    }
  }
  await reviewTab.setViewportSize({ width: 1440, height: 900 });
  await reviewTab.emulateMedia({ colorScheme: 'dark' });
  for (const id of [1, 5, 6, 11]) {
    await go(id);
    await shot(`dark-${id}`);
  }
  await reviewTab.emulateMedia({ colorScheme: 'light' });

  // 키보드로 승인
  await go(1);
  await reviewTab.keyboard.press('Enter');
  c.check(await until(async () => (await now()) === '#002'), '승인하면 다음 항목으로 넘어감');
  const approved = await text(1, true);
  c.check(/^reviewed: \d{4}-\d\d-\d\dT\d\d:\d\d$/m.test(approved ?? '') && (await text(1)) === null, '승인한 항목이 보관되고 승인한 시각이 남음');
  c.check((await h.readOpfs('.pinproof/items/archive/assets/')).split(',').sort().join() === '001-after.png,001.png', '전후 화면이 함께 보관됨');
  // 되돌리기
  const origin1 = approved.replace(/^reviewed: .*\n/m, '');
  await reviewTab.keyboard.press('z');
  c.check(await until(async () => (await now()) === '#001' && (await text(1)) === origin1), '되돌리면 승인 전 내용으로 검수 대기에 돌아옴');
  // 키보드로 반려: 변화 없음은 유형이 미리 골라져 있다
  await reviewTab.keyboard.press('r');
  await reviewTab.locator('.reject').waitFor();
  await shot('1440-reject');
  c.check(await reviewTab.locator('.kind input:checked').getAttribute('value') === '그대로임', '변화 없음 항목은 그대로임이 골라져 있음');
  await reviewTab.keyboard.press('Enter');
  c.check(await until(async () => (await now()) === '#002'), '반려하면 다음 항목으로 넘어감');
  const rejected = (await text(1)) ?? '';
  c.check(/status: 대기/.test(rejected) && !/^sent:/m.test(rejected) && /## 처리 기록[\s\S]*### 반려 [\dT:-]+\n\n- 반려 유형: 그대로임\n$/.test(rejected), '반려 유형이 처리 기록 끝에 남고 대기로 돌아감');
  // 기타는 메모가 있어야 한다
  await reviewTab.keyboard.press('r');
  await reviewTab.keyboard.press('4');
  await reviewTab.keyboard.press('Enter');
  c.check((await reviewTab.locator('.reject-error').textContent()).includes('기타'), '기타는 메모 없이 반려되지 않음');
  await shot('1440-reject-error');
  await reviewTab.keyboard.type('글자 R 과 Z 가 들어간 메모');
  await reviewTab.keyboard.press('Enter');
  c.check(await until(async () => /- 반려 메모: 글자 R 과 Z 가 들어간 메모\n$/.test((await text(2)) ?? '')), '반려 메모가 처리 기록에 남음');
  await reviewTab.waitForTimeout(300);
  await shot('1440-after-reject');
  await go(12);
  c.check((await reviewTab.locator('.cap-fact').allTextContents()).join(' / ') === '화면 폭 1024 / 화면 폭 1280', '창 폭이 다르면 두 폭이 함께 보임');
  await shot('1440-width');
  // 파일이 그 사이 바뀌면 쓰지 않는다
  await go(3);
  await h.writeOpfs(md(3), `${await text(3)}- 추가: 에이전트가 더 적음\n`);
  await reviewTab.keyboard.press('Enter');
  c.check(await until(async () => (await said()).includes('바뀌었습니다')), `파일이 바뀌었으면 승인하지 않고 알림: ${await said()}`);
  c.check((await text(3, true)) === null, '바뀐 파일은 검수 대기에 남음');
  // 모두 승인
  const sweep = reviewTab.getByRole('button', { name: /바뀐 항목 2건 모두 승인/ });
  await sweep.hover();
  await shot('1440-aim');
  await sweep.click();
  c.check(await until(async () => (await text(5, true)) && (await text(6, true))), '바뀐 항목만 한꺼번에 승인됨');
  const left = (await h.readOpfs('.pinproof/items/')).split(',').filter((n) => /^\d+\.md$/.test(n)).map((n) => parseInt(n));
  c.check([3, 4, 7, 8, 9, 10, 11, 12, 13].every((id) => left.includes(id)), `변화 없음과 직접 확인 항목은 남음: ${left}`);
  await reviewTab.keyboard.press('z');
  c.check(await until(async () => (await text(5)) && (await text(6))), '한꺼번에 한 승인도 한 번에 되돌아감');
  await h.panel.bringToFront().catch(() => {});
  await h.snap('during-review');
  // 끝까지
  await reviewTab.bringToFront();
  for (let i = 0; i < 20 && (await reviewTab.locator('.judge').count()); i++) {
    await reviewTab.keyboard.press('Enter');
    await reviewTab.waitForTimeout(250);
  }
  c.check(await reviewTab.locator('.finished').isVisible(), '모두 판정하면 결과가 보임');
  await shot('1440-finished');
  await reviewTab.emulateMedia({ colorScheme: 'dark' });
  await shot('dark-finished');
  c.check(errors.length === 0, `검수 탭 오류 없음 ${errors.join(' / ')}`);
  await panel.waitForTimeout(800);
  await h.snap('after-review');
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  if (errors.length) h.log(`검수 탭 오류: ${errors.join(' / ')}`);
  await reviewTab?.screenshot({ path: `${h.evidence}/review-error.png` }).catch(() => {});
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
  server.closeAllConnections();
  server.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;
