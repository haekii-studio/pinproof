/**
 * 검수 여정(워크트리): 에이전트가 다른 git 워크트리에서 고쳤을 때, [검수 시작] 이 러너에게 워크트리별 개발 서버를 물어
 * 고친 코드를 띄운 서버 주소에서 찍는지 본다. 설치용 빌드와 같은 권한(activeTab)이라 다른 주소로 옮기면 아이콘을 다시 눌러야 한다.
 * - 메인 워크트리 서버(고치기 전)와 워크트리 서버(고친 뒤)를 각자의 폴더에서 켠다. 러너는 lsof 로 이를 찾는다
 * - 서버가 꺼진 워크트리에서 고친 항목은 찍지 않고 이유를 남긴다
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/review-worktree.mjs [--all-urls]
 * --all-urls: <all_urls> 를 받은 상태(사용자가 [주소가 바뀌어도 바로 찍기]를 허락함)와 같게, 아이콘 없이 다른 주소에서 바로 찍는지 본다
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checker, launch } from '../harness.mjs';

const allUrls = process.argv.includes('--all-urls');
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-review-worktree-')));
process.env.PINPROOF_RUNNER_HOME = path.join(work, 'home');
process.env.PINPROOF_SEARCH_ROOT = path.join(work, 'search');
const { installHost } = await import('../../../../../apps/runner/src/native.mjs');

// 프로젝트 저장소와 워크트리 둘(card: 서버 켬, none: 서버 없음)
const ID = '0a1b2c3d-4e5f-4a6b-8c7d-998877665544';
const repo = path.join(work, 'search', 'my-app');
const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
fs.mkdirSync(path.join(repo, '.pinproof', 'runner'), { recursive: true });
fs.writeFileSync(path.join(repo, '.pinproof', 'runner', 'project-id'), `${ID}\n`);
git('init', '-q', '-b', 'main');
git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
const card = path.join(repo, '.claude', 'worktrees', 'card');
const none = path.join(repo, '.claude', 'worktrees', 'none');
git('worktree', 'add', '-q', '-b', 'fix/card', card);
git('worktree', 'add', '-q', '-b', 'fix/none', none);

// 각 폴더에서 켠 개발 서버. FIXED=1 이면 고친 화면
const serverJs = path.join(work, 'server.cjs');
fs.writeFileSync(
  serverJs,
  `const fixed = process.env.FIXED === '1';
require('http').createServer((q, r) => {
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  r.end('<!doctype html><html lang="ko"><meta charset="utf-8"><title>앱</title><body style="font:14px system-ui;margin:24px">' +
    '<div id="a" style="border:1px solid #ccd;width:300px;padding:' + (fixed ? 28 : 16) + 'px">카드 간격</div>' +
    '<button id="b" style="margin-top:12px' + (fixed ? ';background:#1b7f4b;color:#fff' : '') + '">주문 확정</button>' +
    '<p id="c" style="width:300px">' + (fixed ? '배송 안내 문구를 고쳤습니다' : '배송 안내 문구') + '</p></body></html>');
}).listen(0, '127.0.0.1', function () { console.log(this.address().port); });`,
);
const children = [];
const serve = async (cwd, fixed) => {
  const child = spawn(process.execPath, [serverJs], { cwd, env: { ...process.env, FIXED: fixed ? '1' : '0' } });
  children.push(child);
  return Number(await new Promise((r) => child.stdout.once('data', r)));
};
const mainPort = await serve(repo, false);
const cardPort = await serve(path.join(card), true);

const h = await launch({ name: allUrls ? 'review-worktree-all-urls' : 'review-worktree', url: `http://localhost:${mainPort}`, start: '/orders', activeTab: !allUrls });
const c = checker(h.log);
const { app, panel } = h;
const md = (n) => `.pinproof/items/${String(n).padStart(3, '0')}.md`;
const until = async (fn, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await panel.waitForTimeout(150)) if (await fn()) return true;
  return false;
};
/** 찍는 동안 앱 탭에서 아이콘을 누른다(패널은 그대로 둔다) */
const grant = async () => {
  const cdp = await h.ctx.browser().newBrowserCDPSession();
  const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  const tab = targetInfos.find((t) => t.url.startsWith('http://localhost'));
  await cdp.send('Extensions.triggerAction', { id: h.extId, targetId: tab.targetId });
  await new Promise((r) => setTimeout(r, 600));
  const side = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.url.endsWith('/sidepanel.html') && t.type !== 'page');
  if (side) await cdp.send('Target.closeTarget', { targetId: side.targetId }).catch(() => {});
  await cdp.detach();
  h.log(`찍는 중 아이콘 누름: ${tab.url}`);
};

try {
  installHost({ dirs: [path.join(h.profile, 'NativeMessagingHosts')] });
  await h.writeOpfs('.pinproof/runner/project-id', `${ID}\n`);
  await panel.reload();
  await panel.getByLabel('에이전트도 연결').waitFor({ timeout: 10000 });
  await h.connect();
  c.check(await until(async () => (await panel.locator('.notice').allInnerTexts()).some((n) => n.includes('에이전트를 연결했습니다'))), '에이전트 연결');
  if (!allUrls) c.check(await h.pressIcon(), '아이콘을 눌러 찍기 권한을 받음');

  let count = 0;
  for (const [selector, note] of [['#a', '카드 간격'], ['#b', '버튼 색'], ['#c', '서버가 꺼진 워크트리']]) {
    await h.toolbar.element.click();
    await app.locator(selector).click({ position: { x: 4, y: 4 } });
    await h.confirmPopover(note);
    await app.keyboard.press('Escape');
    await app.waitForTimeout(700);
    count++;
    c.check((await h.waitOpfs(md(count), (t) => t.includes(note))) !== null, `#${count} 담음: ${note}`);
  }
  const place = { 1: `fix/card · 커밋 전 · ${card}`, 2: `fix/card · 커밋 전 · ${card}`, 3: `fix/none · 커밋 전 · ${none}` };
  for (let n = 1; n <= count; n++) {
    const text = await h.readOpfs(md(n));
    await h.writeOpfs(md(n), `${text.replace('status: 대기', 'status: 완료')}\n## 처리 기록\n\n### 2026-12-18 10:00\n- 원인: 확인용\n- 수정 위치: ${place[n]}\n`);
  }
  await panel.getByRole('button', { name: '검수 시작' }).waitFor({ timeout: 10000 });

  await panel.getByRole('button', { name: '검수 시작' }).click();
  await panel.waitForTimeout(500);
  const asked = h.dialogs.messages.at(-1) ?? '';
  h.log(`확인 창: ${asked.replace(/\n/g, ' ⏎ ')}`);
  c.check(asked.includes(`localhost:${cardPort} · fix/card · card: #001 #002`), '확인 창: 고친 코드를 띄운 워크트리 서버 주소에서 찍는다고 알림');
  c.check(asked.includes('서버 없음 · fix/none · none: #003'), '확인 창: 서버가 꺼진 워크트리의 항목은 따로 알림');

  const wait = panel.locator('.review-wait');
  const opened = h.ctx.waitForEvent('page', { timeout: 60000 });
  if (allUrls) {
    // <all_urls> 가 있으면 기다리지 않고 바로 찍는다
    const review = await opened;
    c.check(review.url().includes('review.html') && (await wait.count()) === 0, '<all_urls> 가 있으면 아이콘 없이 다른 주소에서 찍고 검수 탭이 열림');
  } else {
    // 다른 주소로 옮기면 아이콘을 눌러 달라고 기다린다
    c.check(await until(async () => (await wait.count()) === 1), '다른 주소로 옮기면 아이콘을 눌러 달라고 기다림');
    c.check((await wait.textContent()).includes(`localhost:${cardPort}`), `기다리는 주소가 보임: ${await wait.textContent()}`);
    c.check((await panel.getByRole('button', { name: '주소가 바뀌어도 바로 찍기' }).count()) === 1, '기다리는 동안 [주소가 바뀌어도 바로 찍기] 가 보임');
    await h.snap('wait-icon');
    await grant();
  }
  const review = await opened;
  if (!allUrls) c.check(review.url().includes('review.html'), '아이콘을 누르면 이어서 찍고 검수 탭이 열림');

  const shots = await panel.evaluate(async (origin) => {
    const db = await new Promise((r) => (indexedDB.open('pinproof').onsuccess = (e) => r(e.target.result)));
    return new Promise((r) => (db.transaction('state').objectStore('state').get(`review:${origin}`).onsuccess = (e) => r(e.target.result)));
  }, h.base);
  for (const [id, s] of Object.entries(shots)) h.log(`#${id} ${s.state} ${s.at ?? ''} ${s.place ?? ''} ${s.reason ?? ''}`);
  c.check(shots[1]?.state === 'changed' && [1, 2].every((n) => shots[n]?.at === `http://localhost:${cardPort}` && shots[n].state !== 'same'), '고친 워크트리 서버에서 찍어 바뀜(또는 크기가 달라 직접 확인)으로 나옴');
  c.check(shots[3]?.state === 'check' && /켜져 있지 않아/.test(shots[3].reason ?? ''), '서버가 꺼진 워크트리의 항목은 찍지 않고 이유를 남김');
  c.check(await until(async () => app.url().startsWith(`http://localhost:${mainPort}/`)), `앱 탭이 원래 주소로 돌아옴: ${app.url()}`);

  await review.setViewportSize({ width: 1440, height: 900 });
  await review.locator('.judge').waitFor();
  const facts = async () => (await review.locator('.cap-fact, .meta .place').allTextContents()).join(' / ');
  // 바뀜 항목으로 간다
  await review.locator('.rail-group button', { hasText: '001' }).click();
  await review.waitForTimeout(300);
  c.check((await facts()).includes(`localhost:${cardPort}`) && (await facts()).includes('fix/card · card'), `검수 탭에 찍은 주소와 수정 위치가 보임: ${await facts()}`);
  await review.screenshot({ path: `${h.evidence}/review-worktree.png` });
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
  for (const child of children) child.kill();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;
