/**
 * PINProof 서버 연결 여정: 실제 apps/server 를 띄우고, 패널 바닥의 [서버 연결] 로 주소 · 토큰을 넣어 연결한 뒤
 * 프롬프트를 복사하면 항목의 원문이 서버에 쌓이는지 MCP(list_handoffs)로 확인한다.
 * 패널에서 승인 · 되돌리기 · 반려하면 그 판정이 앞선 넘김에 붙는지 본다. 서버가 꺼졌을 때 쌓아 두었다가 다시 보내기, 보내기 끄기, 연결 끊기까지 본다.
 * 설치용 빌드와 같은 권한(<all_urls> 없음)으로 올리고, 서버는 localhost 가 아닌 주소로 불러
 * 호스트 권한 없이 서버의 CORS 만으로 보내지는지도 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/server-connect.mjs
 * Docker 이미지로 볼 때: PINPROOF_SERVER_IMAGE=<이미지> 를 주면 같은 여정을 그 이미지의 컨테이너(빈 볼륨)로 본다.
 */
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checker, launch } from '../harness.mjs';

const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const SERVER_BIN = path.join(ROOT, 'apps/server/bin/pinproof-server.mjs');

// localhost 가 아닌 이 컴퓨터의 주소(확장의 기본 호스트 권한 밖). 없으면 127.0.0.1
const lanAddress = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address ?? '127.0.0.1';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-verify-server-'));
const port = 18000 + Math.floor(Math.random() * 2000);
const env = { ...process.env, PINPROOF_DATA_DIR: dataDir, PINPROOF_PORT: String(port), PINPROOF_HOST: '0.0.0.0', NODE_NO_WARNINGS: '1' };
const image = process.env.PINPROOF_SERVER_IMAGE;
const docker = (/** @type {string[]} */ args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const container = `pinproof-verify-${port}`;
const token = image
  ? docker(['run', '--rm', '-v', `${container}:/data`, image, 'token'])
  : execFileSync(process.execPath, [SERVER_BIN, 'token'], { env, encoding: 'utf8' }).trim();
const host = `http://${lanAddress}:${port}`;

/** @type {import('node:child_process').ChildProcess | null} */
let server = null;
let running = false;
const startServer = async () => {
  if (image) docker(['run', '-d', '--rm', '--name', container, '-p', `${port}:8787`, '-v', `${container}:/data`, image]);
  else server = spawn(process.execPath, [SERVER_BIN, 'start'], { env, stdio: 'ignore' });
  running = true;
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${host}/health`).then((r) => r.ok, () => false)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const stopServer = async () => {
  if (!running) return;
  running = false;
  if (image) {
    docker(['stop', container]);
    return;
  }
  const done = new Promise((r) => server?.once('exit', r));
  server?.kill('SIGTERM');
  await done;
  server = null;
};
/** 에이전트가 쓰는 길(MCP)로 서버에 쌓인 넘김을 읽는다 */
const handoffs = async (args = {}) => {
  const res = await fetch(`${host}/mcp`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_handoffs', arguments: args } }),
  });
  return (await res.json()).result.structuredContent;
};

const app = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end('<!doctype html><html lang="ko"><title>주문 앱</title><body style="font:16px system-ui;margin:40px"><button id="buy" style="width:90px;white-space:nowrap;overflow:hidden">지금 바로 무료로 시작하기</button><p id="total">합계 12,400원</p></body></html>');
});
await new Promise((r) => app.listen(0, '127.0.0.1', r));

const h = await launch({ name: 'server-connect', url: `http://localhost:${app.address().port}`, start: '/orders?id=42', activeTab: true });
const c = checker(h.log);
const { panel } = h;
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await panel.waitForTimeout(100)) if (await fn().catch(() => false)) return true;
  return false;
};
const serverBtn = panel.locator('.server-btn');
const pop = panel.getByRole('dialog', { name: 'PINProof 서버' });
const copy = () => panel.locator('.cat.current .cat-copy').click();
const pick = async (selector, note) => {
  await h.app.keyboard.press('Escape');
  await h.toolbar.element.click();
  await h.app.locator(selector).click({ position: { x: 4, y: 4 } });
  await h.confirmPopover(note);
  await h.app.keyboard.press('Escape');
  await h.app.waitForTimeout(600);
};

try {
  c.check(await startServer(), `server-start: 실제 PINProof 서버가 ${host} 에서 켜짐`);
  await h.connect();
  await pick('#buy', '버튼 글자가 잘림');
  c.check((await h.waitOpfs('.pinproof/items/001.md', (t) => t.includes('버튼 글자가 잘림'))) !== null, 'capture: 항목을 담음');

  // Archive 는 서버가 연다. 연결 전에는 열리지 않으므로 링크를 보이지 않는다
  const archive = panel.getByRole('link', { name: 'Archive 이동' });
  c.check((await panel.locator('.version').count()) === 1 && (await archive.count()) === 0, 'archive-link: 서버를 연결하기 전에는 링크가 없음');
  await h.snap('archive-link-off');

  // 미연결이면 복사해도 아무것도 보내지 않는다
  c.check((await serverBtn.textContent())?.trim() === '서버 연결', 'default-off: 처음에는 미연결');
  await copy();
  await panel.waitForTimeout(800);
  c.check((await handoffs()).total === 0, 'default-off: 연결 전에 복사한 것은 보내지 않음');

  // 연결 창: 보낼 내용 미리보기, 틀린 토큰, http 경고
  await serverBtn.click();
  await pop.waitFor();
  await pop.locator('summary', { hasText: '보내는 내용' }).click();
  const preview = (await pop.locator('.server-preview pre').textContent()) ?? '';
  c.check(preview.includes('"type": "verdict"'), 'preview: 검수할 때 보내는 값도 보임');
  c.check(preview.includes('버튼 글자가 잘림') && !preview.includes('/orders') && !preview.includes('#buy') && !preview.includes('localhost'), 'preview: 미리보기에 메모는 있고 주소 · 선택자는 없음');
  c.check((await pop.getByLabel('서버 주소').inputValue()) === 'http://localhost:8787', 'default-host: 주소에 내 컴퓨터의 서버가 채워져 있음');
  await panel.evaluate(() => navigator.clipboard.writeText(''));
  await pop.getByRole('button', { name: '명령어 복사' }).click();
  const guide = pop.locator('.server-command');
  await guide.waitFor();
  const guideText = (await guide.textContent()) ?? '';
  c.check((await h.clipboard()) === 'docker exec pinproof-server-1 pinproof-server token', 'token-command: 토큰을 보는 명령어를 복사');
  c.check(['docker ps', '서버를 켠 컴퓨터'].every((t) => guideText.includes(t)), 'token-command: 실행할 곳과 컨테이너 이름 자리에 넣을 값을 알려 줌');
  await h.snap('token-command');
  await pop.getByLabel('서버 주소').fill(host);
  await pop.getByLabel('토큰').fill('wrong-token-wrong-token-1234');
  c.check(lanAddress === '127.0.0.1' || (await pop.locator('.cleanup-warn', { hasText: 'http 주소라' }).count()) === 1, 'http-warning: 내 컴퓨터가 아닌 http 주소면 경고');
  await h.snap('connect-form');
  await pop.getByRole('button', { name: '연결' }).click();
  c.check(await until(async () => (await pop.getByRole('alert').textContent())?.includes('토큰이 맞지 않습니다')), 'connect-bad-token: 틀린 토큰은 연결하지 않음');

  await pop.getByLabel('토큰').fill(token);
  await pop.getByRole('button', { name: '연결' }).click();
  c.check(await until(async () => (await pop.locator('.server-host').textContent()) === host), 'connect: 맞는 토큰이면 연결되고 주소가 보임');
  c.check((await serverBtn.getAttribute('data-state')) === 'on', 'connect: 바닥 버튼이 연결 상태');
  // 연결하면 그 서버의 Archive 를 새 탭으로 여는 링크가 생기고, 바닥 줄의 버튼과 겹치지 않는다
  c.check((await archive.getAttribute('href')) === `${host}/archive` && (await archive.getAttribute('target')) === '_blank', 'archive-link: 연결한 서버의 Archive 를 새 탭으로 여는 링크');
  const [linkBox, serverBox] = await Promise.all([archive.boundingBox(), serverBtn.boundingBox()]);
  c.check(!!linkBox && !!serverBox && linkBox.x + linkBox.width <= serverBox.x, 'archive-link: 서버 버튼과 겹치지 않음');
  await h.snap('connected');
  await panel.evaluate(() => navigator.clipboard.writeText(''));
  await pop.getByRole('button', { name: '토큰 복사' }).click();
  c.check(await until(async () => (await h.clipboard()) === token), 'token-copy: 연결한 뒤 토큰을 복사');
  c.check(!((await pop.textContent()) ?? '').includes(token), 'token-copy: 토큰 값은 화면에 보이지 않음');
  c.check(await until(async () => (await pop.getByRole('button', { name: '토큰 복사' }).count()) === 1), 'token-copy: 잠시 뒤 버튼이 원래대로');

  // 러너 칸(보내는 곳)이 버튼 오른쪽에 있어도 창이 패널 밖으로 잘리지 않는다. 러너 없이 보려고 같은 클래스의 칸을 끼운다
  const size = panel.viewportSize();
  await panel.evaluate(() => {
    const target = document.createElement('span');
    target.className = 'chip send-target';
    target.id = 'verify-send-target';
    target.innerHTML = '<select><option>백그라운드에서 처리</option></select>';
    document.querySelector('.end-actions')?.append(target);
  });
  for (const width of [320, 400]) {
    await panel.setViewportSize({ width, height: 900 });
    await panel.waitForTimeout(300);
    const box = await pop.boundingBox();
    c.check(!!box && box.x >= 0 && box.x + box.width <= width, `pop-inside: 폭 ${width} 에서 창이 패널 안에 보임 (${Math.round(box?.x ?? NaN)} ~ ${Math.round((box?.x ?? NaN) + (box?.width ?? NaN))})`);
    await h.snap(`pop-inside-${width}`);
  }
  await panel.evaluate(() => document.querySelector('#verify-send-target')?.remove());
  if (size) await panel.setViewportSize(size);
  await panel.keyboard.press('Escape');

  // 넘기면 서버에 쌓인다
  await copy();
  const sentOk = await until(async () => (await handoffs()).total === 1);
  if (!sentOk) {
    h.log(`진단: state=${await serverBtn.getAttribute('data-state')} count=${await panel.locator('.server-count').textContent().catch(() => '-')} notices=${JSON.stringify(await h.notices())}`);
    h.log(`진단 storage: ${JSON.stringify(await panel.evaluate(() => chrome.storage.local.get(['pinproof.collect', 'pinproof.collectQueue'])))}`.slice(0, 1500));
  }
  c.check(sentOk, 'send-copy: 복사하면 서버에 사건 하나가 쌓임');
  const [first] = (await handoffs()).events;
  c.check(first?.memo === '버튼 글자가 잘림' && first.via === 'copy' && first.kind === 'element' && first.env === 'local' && first.target?.tag === 'button', `send-copy: 메모 · 넘긴 방법 · 종류 · 대상 (${JSON.stringify(first)?.slice(0, 160)})`);
  const stored = JSON.stringify(first);
  c.check(!stored.includes('/orders') && !stored.includes('#buy') && !stored.includes('localhost'), 'send-copy: 주소 · 선택자는 서버에 없음');
  const md = (await h.readOpfs('.pinproof/items/001.md')) ?? '';
  c.check(md.includes(`uid: ${first?.uid}`) || md.includes(`uid: "${first?.uid}"`), 'send-copy: 사건의 uid 가 항목 md 의 uid');

  const queueState = await panel.evaluate(() => chrome.storage.local.get('pinproof.collectQueue'));
  c.check(!queueState['pinproof.collectQueue']?.refused, 'send-copy: 서버가 받지 않은 사건 없음');

  // 서버가 꺼져 있으면 쌓아 두고, 넘기기는 그대로 된다
  await stopServer();
  await pick('#total', '합계가 목록과 안 맞음');
  await copy();
  c.check(await until(async () => (await panel.locator('.server-count').textContent()) === '1'), 'queue: 서버가 꺼져 있으면 바닥 버튼에 보내지 못한 수');
  c.check((await h.clipboard()).includes('002.md'), 'queue: 서버가 꺼져도 복사는 됨');
  c.check((await serverBtn.getAttribute('data-state')) === 'warn', 'queue: 바닥 버튼이 경고 상태');
  await h.snap('queued');
  c.check(await startServer(), 'server-restart: 서버를 다시 켬');
  await serverBtn.click();
  await pop.getByRole('button', { name: '다시 보내기' }).click();
  c.check(await until(async () => (await panel.locator('.server-count').count()) === 0), 'retry: [다시 보내기] 로 쌓인 사건을 보냄');
  c.check(await until(async () => (await handoffs({ query: '합계' })).total === 1), 'retry: 다시 보낸 사건이 서버에 있음');

  // 에이전트가 고쳐 완료로 바꾼 뒤 패널에서 검수하면, 판정이 그 넘김에 붙는다
  await panel.keyboard.press('Escape');
  const verdictOf = async (query) => (await handoffs({ query })).events[0]?.verdict ?? null;
  const finished = (await h.readOpfs('.pinproof/items/001.md')).replace('status: 대기', 'status: 완료');
  await h.writeOpfs('.pinproof/items/001.md', `${finished}\n## 처리 기록\n\n- 원인: src/secret/Buy.tsx 의 너비\n- 원인 요약: 글자 길이를 생각하지 않고 너비를 고정함\n- 적용한 규칙: fit-width v2 · 사내-규칙\n- 규칙 결과: secret 화면에서 1건 찾음\n`);
  const ticket = panel.locator('.review-ticket');
  await ticket.locator('.review-note').waitFor({ timeout: 15000 });
  await ticket.getByRole('button', { name: '승인', exact: true }).click();
  c.check(await until(async () => (await verdictOf('버튼'))?.result === 'approved'), 'verdict: 승인하면 그 넘김에 승인이 붙음');
  c.check((await verdictOf('버튼'))?.cause === '글자 길이를 생각하지 않고 너비를 고정함' && (await handoffs({ cause: 'any' })).total === 1, 'verdict-cause: 원인 요약이 판정에 붙어 MCP 로 조회됨');
  c.check(JSON.stringify((await verdictOf('버튼'))?.rules) === '[{"name":"fit-width","version":2}]' && (await handoffs({ rule: 'fit-width v2' })).total === 1, 'verdict-rules: 버전이 있는 규칙만 판정에 붙어 MCP 로 조회됨');
  await ticket.getByRole('button', { name: '#001 판정 되돌리기' }).click();
  c.check(await until(async () => (await verdictOf('버튼')) === null), 'verdict-undo: 판정을 되돌리면 서버에서도 빠짐');
  await ticket.locator('.review-note').waitFor();
  await ticket.getByRole('button', { name: '반려', exact: true }).click();
  await ticket.locator('.review-kinds label', { hasText: '다르게 바뀜' }).click();
  await ticket.getByLabel('반려 메모').fill('너비만 늘고 글자는 그대로');
  await h.snap('verdict-reject');
  await ticket.getByRole('button', { name: '반려하기' }).click();
  c.check(await until(async () => (await verdictOf('버튼'))?.rejection?.type === 'changed-differently'), 'verdict: 반려하면 유형이 붙음');
  const verdict = await verdictOf('버튼');
  c.check(verdict?.rejection?.memo === '너비만 늘고 글자는 그대로' && !JSON.stringify((await handoffs()).events).includes('secret'), 'verdict: 반려 메모는 가고 원인 요약과 규칙 말고 처리 기록은 가지 않음');
  await serverBtn.click();

  // 끄면 그 뒤로는 쌓지도 않는다
  await pop.getByRole('button', { name: '넘김 · 검수 보내기' }).click();
  c.check(await until(async () => (await pop.getByRole('button', { name: '넘김 · 검수 보내기' }).getAttribute('aria-pressed')) === 'false'), 'pause: 보내기를 끔');
  await h.snap('paused');
  await panel.keyboard.press('Escape');
  await copy();
  await panel.waitForTimeout(1000);
  c.check((await handoffs()).total === 2 && (await panel.locator('.server-count').count()) === 0, 'pause: 끈 뒤에 넘긴 것은 보내지도 쌓지도 않음');

  // 연결 끊기
  await serverBtn.click();
  await pop.getByRole('button', { name: '연결 끊기' }).click();
  c.check(await until(async () => (await serverBtn.textContent())?.trim() === '서버 연결'), 'disconnect: 연결을 끊으면 미연결로');
  c.check((await archive.count()) === 0, 'archive-link: 연결을 끊으면 링크가 사라짐');
  c.check(!((await h.notices()) ?? []).some((n) => n.includes('저장 실패')), 'no-save-failure: 저장 실패 알림 없음');
  await h.snap('end');
} catch (e) {
  c.fail(`예외: ${e.message}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
  await stopServer().catch(() => {});
  app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  if (image) {
    try {
      docker(['volume', 'rm', '-f', container]);
    } catch {}
  }
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;
