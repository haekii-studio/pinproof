/**
 * 검수 여정: 담기 → 에이전트가 고침(앱이 바뀌고 status: 완료) → 패널 검수 대기에서 번호를 골라 담을 때 화면 보기 →
 * [페이지로 이동] 으로 앱 탭을 그 화면으로 옮겨 요소 반짝임 → 승인 · 반려(유형 · 메모) · 되돌리기.
 * 수정 후 화면은 찍지 않는다. 사람이 앱 탭에서 직접 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/review.mjs
 */
import http from 'node:http';
import { checker, launch } from '../harness.mjs';

let fixed = false;
const css = `*{box-sizing:border-box}body{font:14px/1.6 system-ui,sans-serif;margin:0;color:#223}main{padding:24px}.card{border:1px solid #ccd;border-radius:8px;padding:16px;width:300px;margin:14px 0}.gap{height:900px}`;
const page = (body) => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>검수 앱</title><style>${css}</style><body><main>${body}</main></body></html>`;
const orders = () => page(`<div class="card" id="top-card" style="${fixed ? 'padding:28px' : ''}">오늘 주문 12건</div><p id="copy">지금 ${fixed ? '무료로 시작하기' : '무료로 시작 하기'}를 누르세요.</p>`);
const detail = () => page(`<div class="gap"></div><div class="card" id="far">아래쪽 카드</div><div class="gap"></div>`);
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(pathname === '/detail' ? detail() : orders());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const h = await launch({ name: 'review', url: `http://localhost:${server.address().port}`, start: '/orders' });
const c = checker(h.log);
const { app, panel } = h;
const md = (n) => `.pinproof/items/${String(n).padStart(3, '0')}.md`;
const archived = (n) => md(n).replace('items/', 'items/archive/');
const ticket = panel.locator('.review-ticket');
const notice = () => panel.locator('.notice').textContent().catch(() => '');
const until = async (fn, tries = 50) => {
  for (let i = 0; i < tries; i++) {
    if (await fn()) return true;
    await panel.waitForTimeout(100);
  }
  return false;
};
let count = 0;
const stored = async (note) => {
  await h.confirmPopover(note);
  await app.waitForTimeout(600);
  count++;
  c.check((await h.waitOpfs(md(count), (t) => t.includes(note))) !== null, `#${count} 담음: ${note}`);
};
const pick = async (selector, note) => {
  await app.keyboard.press('Escape');
  await h.toolbar.element.click();
  await app.locator(selector).click({ position: { x: 4, y: 4 } });
  await stored(note);
};
const choose = async (id) => {
  const no = String(id).padStart(3, '0');
  await ticket.locator('.review-strip button', { hasText: no }).click();
  await ticket.locator('.review-strip button[aria-pressed="true"]', { hasText: no }).waitFor();
  await ticket.locator('.review-note').waitFor();
};

try {
  await h.connect();
  await pick('#top-card', '카드 여백');
  await app.goto(`${h.base}/detail`);
  await app.locator('#far').scrollIntoViewIfNeeded();
  await pick('#far', '아래쪽 카드');
  await app.goto(`${h.base}/orders`);
  await pick('#copy', '문구');
  await app.keyboard.press('Escape');

  // 에이전트가 고치고 완료로 바꾼다. #2 는 다른 워크트리에서 고쳤다고 적는다
  fixed = true;
  for (let n = 1; n <= count; n++) {
    const where = n === 2 ? '\n- 수정 위치: fix/card · 커밋 전 · /w/app/.claude/worktrees/card-gap' : '\n- 수정 위치: main · 1234567 · 메인 워크트리';
    await h.writeOpfs(md(n), `${(await h.readOpfs(md(n))).replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n- 원인: 확인용 ${n}${where}\n`);
  }
  await app.goto(`${h.base}/orders?from=home`);
  await ticket.locator('.review-strip').waitFor({ timeout: 8000 });
  c.check((await h.readOpfs('.pinproof/items/archive/')) === null, '완료로 바꿔도 승인 전에는 보관하지 않음');
  c.check((await ticket.locator('.review-count').textContent()) === '3건', '검수 대기에 완료 항목 수가 보임');
  c.check((await ticket.locator('.review-strip button[aria-pressed="true"]').textContent()) === '001', '맨 앞 항목이 골라져 있음');
  c.check((await h.ctx.pages()).every((p) => !p.url().includes('review.html')), '검수 탭을 따로 열지 않음');

  // 담을 때 화면과 기록
  await ticket.locator('.review-before img').waitFor();
  c.check((await ticket.locator('.review-before img').evaluate((img) => img.naturalWidth)) > 0, '고른 항목의 담을 때 화면이 패널에 보임');
  c.check((await ticket.locator('.review-note').textContent()) === '카드 여백', '메모가 보임');
  c.check((await ticket.locator('.review-record').textContent()).includes('원인: 확인용 1'), '처리 기록이 보임');
  await h.snap('review-001');
  await choose(2);
  c.check((await ticket.locator('.review-meta').textContent()).includes('fix/card · card-gap'), '다른 워크트리에서 고쳤으면 수정 위치가 보임');
  await h.snap('review-002');

  // 페이지로 이동: 다른 화면이면 옮기고 요소를 반짝인다
  await ticket.getByRole('button', { name: '페이지로 이동' }).click();
  await app.waitForURL(/\/detail$/, { timeout: 8000 });
  c.check(await until(async () => (await app.evaluate(() => scrollY)) > 400), '[페이지로 이동] 은 앱 탭을 담은 화면으로 옮기고 그 요소로 스크롤');
  // 같은 화면이면 새로 읽는다
  const loads = await app.evaluate(() => performance.timeOrigin);
  await ticket.getByRole('button', { name: '페이지로 이동' }).click();
  c.check(await until(async () => (await app.evaluate(() => performance.timeOrigin).catch(() => loads)) !== loads), '이미 그 화면이면 고친 코드가 보이도록 새로 읽음');

  // 승인
  await choose(1);
  await ticket.getByRole('button', { name: '승인', exact: true }).click();
  c.check(await until(async () => (await h.readOpfs(archived(1))) !== null), '승인하면 보관함으로 옮김');
  c.check(/^reviewed: \d{4}-\d\d-\d\dT\d\d:\d\d$/m.test((await h.readOpfs(archived(1))) ?? ''), '승인한 시각이 남음');
  c.check((await h.readOpfs('.pinproof/items/archive/assets/')) === '001.png', '담을 때 화면도 함께 보관');
  c.check(await until(async () => (await ticket.locator('.review-strip button').allTextContents()).join() === '002,003'), '승인한 번호는 검수 대기에서 빠짐');
  // 되돌리기
  const before = (await h.readOpfs(archived(1))).replace(/^reviewed: .*\n/m, '');
  await ticket.getByRole('button', { name: '#001 판정 되돌리기' }).click();
  c.check(await until(async () => (await h.readOpfs(md(1))) === before), '되돌리면 승인 전 내용으로 검수 대기에 돌아옴');

  // 반려: 유형이 없으면, 기타는 메모가 없으면 쓰지 않는다
  await choose(3);
  await ticket.getByRole('button', { name: '반려', exact: true }).click();
  await ticket.getByRole('button', { name: '반려하기' }).click();
  c.check((await ticket.locator('.review-error').textContent()).includes('유형'), '유형 없이는 반려되지 않음');
  await ticket.locator('.review-kinds label', { hasText: '기타' }).click();
  await ticket.getByRole('button', { name: '반려하기' }).click();
  c.check((await ticket.locator('.review-error').textContent()).includes('기타'), '기타는 메모 없이 반려되지 않음');
  await h.snap('review-reject');
  await ticket.getByLabel('반려 메모').fill('띄어쓰기가 그대로');
  await ticket.getByRole('button', { name: '반려하기' }).click();
  c.check(await until(async () => /- 반려 메모: 띄어쓰기가 그대로\n$/.test((await h.readOpfs(md(3))) ?? '')), '반려 유형과 메모가 처리 기록 끝에 남음');
  const rejected = (await h.readOpfs(md(3))) ?? '';
  c.check(/status: 대기/.test(rejected) && !/^sent:/m.test(rejected), '반려하면 대기로 돌아가고 넘김 표시가 지워짐');
  c.check(await until(async () => !(await ticket.locator('.review-strip button', { hasText: '003' }).count())), '반려한 번호는 검수 대기에서 빠짐');

  // 그 사이 파일이 바뀌었으면 쓰지 않는다
  await choose(2);
  await h.writeOpfs(md(2), `${await h.readOpfs(md(2))}- 추가: 에이전트가 더 적음\n`);
  await ticket.getByRole('button', { name: '승인', exact: true }).click();
  c.check(await until(async () => (await notice()).includes('바뀌었습니다')), '보여 준 뒤 파일이 바뀌었으면 승인하지 않고 알림');
  c.check((await h.readOpfs(archived(2))) === null, '바뀐 파일은 검수 대기에 남음');
  await ticket.getByRole('button', { name: '승인', exact: true }).click();
  c.check(await until(async () => (await h.readOpfs(archived(2))) !== null), '다시 읽은 뒤에는 승인됨');

  await choose(1);
  await ticket.getByRole('button', { name: '승인', exact: true }).click();
  c.check(await until(async () => !(await ticket.locator('.review-strip').count())), '모두 판정하면 번호표가 사라짐');
  c.check(await ticket.getByRole('button', { name: '#001 판정 되돌리기' }).isVisible(), '마지막 판정은 되돌릴 수 있게 남음');
  await h.snap('review-done');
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
