/**
 * 여정: 에이전트 연결과 보내기 (docs/features/agent-link.md)
 * 러너를 이 프로필의 Chrome 에 등록 → 폴더 연결 때 [에이전트도 연결] → 러너가 디스크 폴더를 찾아 연결하고 켜짐 →
 * 연결이 풀린 폴더는 오른쪽 아래 [에이전트 연결] → 러너 연결 표시가 있으면 복사 · 보내기 아이콘 → 보내기가 요청 파일을 씀 → 처리가 끝나면 알림.
 * 대역: 패널의 폴더는 OPFS 라 러너가 디스크에 쓰는 연결 표시와 요청 처리를 볼 수 없다. 그 부분은 OPFS 에 상태 · 요청 파일을 직접 써서 흉내 낸다.
 * 실제 러너 프로세스와 Chrome 호스트는 진짜로 돈다(임시 홈 · 임시 찾기 폴더).
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/agent-link.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, checker } from '../harness.mjs';

// 러너는 이 환경 변수로 설정 · 찾기 위치를 바꾼다. install-host 가 실행 파일에 적어 Chrome 이 켠 호스트도 같은 곳을 본다
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-agent-link-'));
process.env.PINPROOF_RUNNER_HOME = path.join(work, 'home');
process.env.PINPROOF_SEARCH_ROOT = path.join(work, 'search');
const { installHost, runnerPid } = await import('../../../../../apps/runner/src/native.mjs');
const { loadConfig, saveConfig } = await import('../../../../../apps/runner/src/runner.mjs');

// 패널의 폴더(OPFS)와 디스크의 폴더가 같은 프로젝트라는 표시
const ID = '0a1b2c3d-4e5f-4a6b-8c7d-112233445566';
const disk = path.join(work, 'search', 'clients', 'my-app');
fs.mkdirSync(path.join(disk, '.pinproof', 'runner'), { recursive: true });
fs.writeFileSync(path.join(disk, '.pinproof', 'runner', 'project-id'), `${ID}\n`);

// 대역 터미널: 호스트가 [터미널에서 열기] 로 켜는 x-terminal-emulator. 받은 스크립트(watch)를 실행하고 출력을 파일에 남긴다.
// install-host 가 지금 PATH 를 실행 파일에 적으므로, 등록 전에 PATH 앞에 둔다
const fakeBin = path.join(work, 'bin');
const terminalOut = path.join(work, 'terminal.out');
fs.mkdirSync(fakeBin, { recursive: true });
fs.writeFileSync(path.join(fakeBin, 'x-terminal-emulator'), `#!/bin/sh\n"$2" > '${terminalOut}' 2>&1 < /dev/null\n`, { mode: 0o755 });
// 대역 claude(받은 인자를 출력) · xdg-open(받은 링크를 파일에 씀): 보내는 곳이 터미널 · Claude 앱일 때 쓴다
const linkOut = path.join(work, 'link.out');
fs.writeFileSync(path.join(fakeBin, 'claude'), '#!/bin/sh\nprintf "claude args: %s\\n" "$@"\n', { mode: 0o755 });
fs.writeFileSync(path.join(fakeBin, 'xdg-open'), `#!/bin/sh\nprintf "%s" "$1" > '${linkOut}'\n`, { mode: 0o755 });
process.env.PATH = `${fakeBin}${path.delimiter}${process.env.PATH}`;

const h = await launch({ name: 'agent-link' });
const c = checker(h.log);
const { app, panel } = h;
const notices = () => panel.locator('.notice').allInnerTexts();
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};
const noticed = (text) => until(async () => (await notices()).some((t) => t.includes(text)));
const heartbeat = () =>
  h.writeOpfs('.pinproof/runner/status.json', JSON.stringify({ protocol: 2, version: '0.1.0', agent: 'claude', pid: 1, updatedAt: new Date().toISOString(), busy: null }));

try {
  await panel.getByRole('button', { name: '프로젝트 폴더 연결' }).waitFor();
  c.check((await panel.getByLabel('에이전트도 연결').count()) === 0, 'agent-link-hidden: 러너를 등록하지 않았으면 [에이전트도 연결] 이 없다');

  // 설치: update-pinproof 가 하는 install-host 와 같다(등록 위치만 이 프로필)
  installHost({ dirs: [path.join(h.profile, 'NativeMessagingHosts')] });
  await h.writeOpfs('.pinproof/runner/project-id', `${ID}\n`);
  await panel.reload();
  const box = panel.getByLabel('에이전트도 연결');
  c.check(await until(async () => (await box.count()) === 1), 'agent-link-checkbox: 등록하면 Chrome 을 다시 켜지 않아도 체크박스가 보인다');
  c.check(await box.isChecked(), 'agent-link-checkbox: 처음에 켜져 있다');
  await h.snap('checkbox');

  await h.connect();
  c.check(await noticed('에이전트를 연결했습니다'), 'agent-link-connect: 폴더 연결과 함께 에이전트를 연결했다는 알림');
  c.check(loadConfig().projects.includes(disk), 'agent-link-connect: 러너 설정에 디스크 폴더가 연결됨');
  c.check(await until(() => Boolean(runnerPid())), 'agent-link-connect: 러너가 Chrome 과 떨어진 프로세스로 켜짐');
  c.check(await until(() => fs.existsSync(path.join(disk, '.pinproof', 'runner', 'status.json'))), 'agent-link-connect: 러너가 디스크 폴더에 연결 표시를 씀');

  // 연결이 풀린 폴더
  saveConfig({ ...loadConfig(), projects: [] });
  await panel.reload();
  const link = panel.getByRole('button', { name: '에이전트 연결' });
  c.check(await until(async () => (await link.count()) === 1), 'agent-link-button: 연결되지 않은 폴더는 [에이전트 연결] 이 보인다');
  const [b, v, p] = await Promise.all([link.boundingBox(), panel.locator('.panel-meta').boundingBox(), panel.locator('.panel').boundingBox()]);
  c.check(Math.abs(b.y + b.height / 2 - (v.y + v.height / 2)) < 4 && p.x + p.width - (b.x + b.width) < 20, 'agent-link-button: 버전 줄의 오른쪽 끝에 있다');
  await h.snap('link-button');
  await link.click();
  c.check(await until(async () => (await link.count()) === 0), 'agent-link-button: 누르면 연결되고 사라진다');

  // 보내기: 러너의 연결 표시를 OPFS 에 흉내 낸다
  await h.toolbar.element.click();
  await app.click('h1');
  await h.confirmPopover('보낼 항목');
  await app.keyboard.press('Escape');
  await h.waitOpfs('.pinproof/items/001.md', (t) => t.includes('보낼 항목'));
  c.check((await panel.getByRole('button', { name: /에게 보내기$/ }).count()) === 0, 'agent-send-hidden: 러너 연결 표시가 없으면 보내기 버튼이 없다');
  await heartbeat();
  const send = panel.locator('.cat-acts .cat-send');
  c.check(await until(async () => (await send.count()) === 1, 8000), 'agent-send-buttons: 연결 표시가 최근이면 복사 · 보내기 아이콘 버튼');
  c.check((await panel.locator('.cat-acts').getByRole('button', { name: '프롬프트 복사' }).count()) === 1, 'agent-send-buttons: 복사 아이콘도 함께 있다');
  await h.snap('send-buttons');
  await send.click();
  c.check(await noticed('보냈습니다'), 'agent-send: 보냈다는 알림');
  const names = String((await h.readOpfs('.pinproof/requests/')) ?? '').split(',').filter((n) => n.endsWith('.json'));
  c.check(names.length === 1, `agent-send: 요청 파일 하나(${names})`);
  const file = `.pinproof/requests/${names[0]}`;
  const request = JSON.parse(await h.readOpfs(file));
  c.check(request.state === 'queued' && request.items.join() === '001.md', `agent-send: 요청에 항목 001.md, queued (${request.state}, ${request.items})`);
  c.check(await until(async () => (await send.getAttribute('aria-label')) === 'claude 진행 보기' && (await send.getAttribute('aria-busy')) === 'true'), 'agent-send-pending: 처리 중에는 보내기가 스피너 · 진행 보기 버튼이 된다');
  await send.click();
  const catLive = panel.locator('.cat .agent-live').first();
  c.check(await until(async () => (await catLive.locator('.agent-lines').textContent())?.includes('차례를 기다리는 중입니다')), 'agent-progress: 누르면 진행이 펼쳐지고, 시작 전이면 기다린다는 한 줄');

  // 러너가 맡아 stream-json 로그를 쓰는 것처럼: OPFS(패널)와 디스크(호스트 · watch) 양쪽에 같은 로그와 요청을 둔다
  const logRel = `runner/logs/${request.id}.log`;
  const events = [
    { type: 'system', subtype: 'init', model: 'claude-test' },
    { type: 'assistant', message: { content: [{ type: 'text', text: '항목을 읽겠습니다.' }, { type: 'tool_use', name: 'Read', input: { file_path: '.pinproof/items/001.md' } }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'git fetch origin main' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content: 'Claude requested permissions to use Bash, but you have not granted it yet.' }] } },
  ];
  const logText = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
  await heartbeat();
  await h.writeOpfs(`.pinproof/${logRel}`, logText);
  await h.writeOpfs(file, JSON.stringify({ ...request, state: 'running', startedAt: new Date().toISOString(), agent: 'claude', sessionId: 'test-session', log: logRel }));
  fs.mkdirSync(path.join(disk, '.pinproof', 'runner', 'logs'), { recursive: true });
  fs.mkdirSync(path.join(disk, '.pinproof', 'requests'), { recursive: true });
  fs.writeFileSync(path.join(disk, '.pinproof', logRel), logText);
  // 디스크 쪽은 끝난 요청으로 둬서 watch 가 진행을 다 쓰고 바로 끝나게 한다(대역 터미널에는 키보드가 없다)
  fs.writeFileSync(path.join(disk, '.pinproof', 'requests', names[0]), JSON.stringify({ ...request, state: 'incomplete', agent: 'claude', sessionId: 'test-session', log: logRel, incomplete: ['001.md'] }));
  c.check(await until(async () => (await catLive.locator('.line.tool').count()) === 2), 'agent-progress: 로그의 도구 호출이 진행 줄로 보인다');
  c.check((await catLive.locator('.line.error').textContent())?.includes('permissions'), 'agent-progress: 거부된 도구가 오류 줄로 보인다');
  await h.snap('progress');
  await catLive.getByRole('button', { name: '터미널에서 열기' }).click();
  c.check(await noticed('터미널을 열었습니다'), 'agent-terminal: 호스트가 터미널 새 창을 열었다는 알림');
  c.check(await until(async () => fs.existsSync(terminalOut) && fs.readFileSync(terminalOut, 'utf8').includes('처리 미완료'), 10000), 'agent-terminal: 터미널에서 watch 가 돌아 끝까지 보여 준다');
  const shown = fs.existsSync(terminalOut) ? fs.readFileSync(terminalOut, 'utf8') : '';
  c.check(shown.includes('[Read] .pinproof/items/001.md') && shown.includes('[Bash] git fetch origin main'), `agent-terminal: 터미널에도 같은 진행 줄 (${shown.split('\n').length}줄)`);
  h.log(`터미널 출력:\n${shown}`);

  // 러너가 처리를 끝낸 것처럼 요청 상태를 바꾼다
  await heartbeat();
  await h.writeOpfs(file, JSON.stringify({ ...request, state: 'done', completed: ['001.md'], incomplete: [], finishedAt: new Date().toISOString() }));
  c.check(await noticed('처리를 마쳤습니다'), 'agent-send-done: 처리가 끝나면 알림');
  await h.snap('done');

  // 항목 하나만 보내기: 펼친 항목의 버튼 줄
  const row = h.rows().first();
  if ((await row.locator('.ev-head').getAttribute('aria-expanded')) !== 'true') await row.locator('.ev-head').click();
  const itemSend = row.locator('.ev-actions .item-send');
  c.check(await until(async () => (await itemSend.getAttribute('aria-label')) === 'claude에게 보내기' && (await row.locator('.ev-actions').getByRole('button', { name: '프롬프트 복사' }).count()) === 1), 'agent-send-item: 펼친 항목에 복사 · 보내기 아이콘');
  await h.snap('item-send');
  await itemSend.click();
  const fresh = async () => String((await h.readOpfs('.pinproof/requests/')) ?? '').split(',').filter((n) => n.endsWith('.json') && !names.includes(n));
  await until(async () => (await fresh()).length > 0);
  const after = await fresh();
  c.check(after.length === 1, `agent-send-item: 새 요청 파일 하나(${after})`);
  const one = JSON.parse(await h.readOpfs(`.pinproof/requests/${after[0]}`));
  c.check(one.state === 'queued' && one.items.join() === '001.md' && one.category === '카테고리 없음', `agent-send-item: 그 항목 하나만 담은 요청 (${one.items}, ${one.category})`);
  c.check(await until(async () => (await itemSend.getAttribute('aria-label')) === 'claude 진행 보기'), 'agent-send-item: 그 항목이 든 요청이 끝나기 전에는 진행 보기 버튼이 된다');
  await itemSend.click();
  c.check(await until(async () => (await row.locator('.agent-live').count()) === 1), 'agent-progress: 항목의 진행 보기도 펼쳐진다');
  c.check((await panel.locator('.notice.warn').count()) === 0, '경고 알림 없음');

  // 에이전트는 정상으로 끝났지만 항목이 완료되지 않은 경우(권한 거부 등): 러너가 남기는 incomplete 상태 · message · resumeCommand 를 흉내 낸다
  await heartbeat();
  const resumeCommand = `cd /tmp/app && claude --resume ${'0'.repeat(8)}-0000-0000-0000-000000000000`;
  const message = '워크트리를 만드는 git 명령이 승인에 걸려 코드는 고치지 못했습니다.';
  await h.writeOpfs(`.pinproof/requests/${after[0]}`, JSON.stringify({ ...one, state: 'incomplete', exitCode: 0, completed: [], incomplete: ['001.md'], message, resumeCommand, finishedAt: new Date().toISOString() }));
  c.check(await noticed('미완료로 끝났습니다'), 'agent-send-incomplete: "처리를 마쳤습니다" 대신 미완료 경고');
  c.check(await until(async () => (await row.locator('.tag.stopped.incomplete').textContent()) === '미완료'), 'agent-send-incomplete: 항목 머리 표시가 넘김 대신 미완료');
  c.check((await row.locator('.agent-msg').textContent()) === message, 'agent-send-incomplete: 펼친 항목에 에이전트의 마지막 말');
  c.check(!(await itemSend.isDisabled()), 'agent-send-incomplete: 다시 보낼 수 있다');
  await h.snap('incomplete');
  const resume = row.getByRole('button', { name: '터미널에서 이어 열기' });
  c.check((await resume.getAttribute('title')) === resumeCommand, 'agent-send-incomplete: 이어 열기 버튼이 러너가 남긴 명령을 가진다');
  // 앞에서 패널을 새로고침해 clipboard() 가로채기가 풀려 있으므로, 복사는 알림으로 확인한다
  await resume.click();
  // 이 요청은 OPFS 에만 있어 호스트가 디스크에서 찾지 못한다. 터미널을 못 열면 이어 열기 명령을 복사한다
  c.check(await noticed('이어 열기 명령을 복사했습니다'), 'agent-send-incomplete: 터미널을 열 수 없으면 이어 열기 명령을 복사한다');

  // 실행 오류는 미완료와 구분해 실패로 보인다
  await heartbeat();
  await h.writeOpfs(`.pinproof/requests/${after[0]}`, JSON.stringify({ ...one, state: 'failed', exitCode: 1, error: '에이전트가 코드 1 로 끝났습니다. 로그를 확인하세요.', completed: [], incomplete: ['001.md'], message: 'Error: 인증이 필요합니다', finishedAt: new Date().toISOString() }));
  c.check(await noticed('처리가 실패했습니다'), 'agent-send-failed: 실패 경고');
  c.check(await until(async () => (await row.locator('.tag.stopped.failed').textContent()) === '실패'), 'agent-send-failed: 항목 머리 표시가 실패');
  c.check((await row.locator('.agent-error').textContent())?.includes('코드 1'), 'agent-send-failed: 펼친 항목에 오류');
  await h.snap('failed');

  // 보내는 곳: 터미널 · Claude 앱. 러너 요청 없이 호스트가 대화형 세션을 연다. 호스트는 디스크의 항목 파일을 확인한다
  fs.mkdirSync(path.join(disk, '.pinproof', 'items'), { recursive: true });
  fs.writeFileSync(path.join(disk, '.pinproof', 'items', '001.md'), '---\nstatus: 대기\n---\n');
  const target = panel.getByLabel('보내는 곳');
  c.check((await target.inputValue()) === 'background', 'send-target: 기본은 백그라운드');
  await target.selectOption('terminal');
  c.check(await until(async () => (await itemSend.getAttribute('aria-label')) === 'Claude에게 보내기'), 'send-target: 터미널을 고르면 보내기 이름이 Claude');
  fs.rmSync(terminalOut, { force: true });
  await itemSend.click();
  c.check(await noticed('터미널에서 열었습니다'), 'send-target-terminal: 터미널에서 열었다는 알림');
  c.check(await until(async () => fs.existsSync(terminalOut) && fs.readFileSync(terminalOut, 'utf8').includes('.pinproof/items/001.md')), 'send-target-terminal: 터미널에서 대화형 claude 가 프롬프트와 함께 켜졌다');
  h.log(`터미널 출력:\n${fs.existsSync(terminalOut) ? fs.readFileSync(terminalOut, 'utf8') : ''}`);
  await target.selectOption('desktop');
  await itemSend.click();
  c.check(await noticed('Claude 앱에서 열었습니다'), 'send-target-desktop: Claude 앱에서 열었다는 알림');
  c.check(await until(async () => fs.existsSync(linkOut)), 'send-target-desktop: 링크를 열었다');
  const opened = fs.existsSync(linkOut) ? new URL(fs.readFileSync(linkOut, 'utf8')) : null;
  c.check(opened?.href.startsWith('claude://code/new?') && opened.searchParams.get('folder') === disk && opened.searchParams.get('q')?.includes('.pinproof/items/001.md'), `send-target-desktop: claude://code/new 에 폴더와 프롬프트 (${opened?.href.slice(0, 80)})`);
  c.check(await until(async () => (await row.locator('.tag.stopped').count()) === 0), 'send-target: 다시 보낸 항목은 앞의 실패 표시가 사라진다');
  await h.snap('send-target');
  await panel.reload();
  c.check(await until(async () => (await panel.getByLabel('보내는 곳').inputValue()) === 'desktop'), 'send-target: 고른 곳을 기억한다');

  // 멈추기: 백그라운드 요청을 패널에서 멈춘다. 호스트가 디스크의 요청을 고치고 에이전트를 끝낸다(OPFS 쪽은 러너 대신 흉내 낸다)
  await panel.getByLabel('보내는 곳').selectOption('background');
  const row2 = h.rows().first();
  if ((await row2.locator('.ev-head').getAttribute('aria-expanded')) !== 'true') await row2.locator('.ev-head').click();
  const send2 = row2.locator('.ev-actions .item-send');
  await heartbeat();
  const known = String((await h.readOpfs('.pinproof/requests/')) ?? '').split(',');
  // 요청 id 는 초 단위라, 앞 단계 요청과 같은 초에 만들면 어느 쪽이 마지막인지 정해지지 않는다
  await new Promise((r) => setTimeout(r, 1100));
  await send2.click();
  const newer = async () => String((await h.readOpfs('.pinproof/requests/')) ?? '').split(',').filter((n) => n.endsWith('.json') && !known.includes(n));
  await until(async () => (await newer()).length > 0);
  const [queuedName] = await newer();
  const queued = JSON.parse(await h.readOpfs(`.pinproof/requests/${queuedName}`));
  const diskFile = (name) => path.join(disk, '.pinproof', 'requests', name);
  fs.writeFileSync(diskFile(queuedName), JSON.stringify(queued));
  await until(async () => (await send2.getAttribute('aria-label')) === 'claude 진행 보기');
  await send2.click();
  const live2 = row2.locator('.agent-live');
  c.check(await until(async () => (await live2.getByRole('button', { name: '멈추기' }).count()) === 1), 'agent-stop: 진행 보기에 [멈추기] 가 있다');
  await h.snap('stop-button');
  await live2.getByRole('button', { name: '멈추기' }).click();
  c.check(await noticed('보내기를 취소했습니다'), 'agent-stop-queued: 기다리던 요청은 취소했다는 알림');
  const cancelled = JSON.parse(fs.readFileSync(diskFile(queuedName), 'utf8'));
  c.check(cancelled.state === 'incomplete' && cancelled.stopped === true && cancelled.incomplete?.join() === '001.md', `agent-stop-queued: 호스트가 요청을 멈춤으로 끝냈다 (${cancelled.state}, stopped=${cancelled.stopped})`);
  await heartbeat();
  await h.writeOpfs(`.pinproof/requests/${queuedName}`, JSON.stringify(cancelled));
  c.check(await noticed('처리를 멈췄습니다'), 'agent-stop: 멈춤으로 끝나면 알림(미완료 경고가 아님)');
  const stoppedTag = row2.locator('.tag.stopped.incomplete');
  const tagShown = await until(async () => (await stoppedTag.count()) === 1 && (await stoppedTag.textContent()) === '멈춤');
  c.check(tagShown, `agent-stop: 항목 머리 표시가 멈춤 (${tagShown ? '' : await row2.locator('.ev-head').innerText()})`);
  c.check(!(await send2.isDisabled()), 'agent-stop: 다시 보낼 수 있다');
  await h.snap('stopped');

  // 처리 중인 요청: 호스트가 멈춤 표시를 남기고 에이전트 프로세스를 끝낸다
  const known2 = String((await h.readOpfs('.pinproof/requests/')) ?? '').split(',');
  await heartbeat();
  await send2.click();
  const newer2 = async () => String((await h.readOpfs('.pinproof/requests/')) ?? '').split(',').filter((n) => n.endsWith('.json') && !known2.includes(n));
  await until(async () => (await newer2()).length > 0);
  const [runName] = await newer2();
  const base = JSON.parse(await h.readOpfs(`.pinproof/requests/${runName}`));
  const { spawn } = await import('node:child_process');
  const agentProc = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
  const runningReq = { ...base, state: 'running', agent: 'claude', startedAt: new Date().toISOString(), agentPid: agentProc.pid };
  fs.writeFileSync(diskFile(runName), JSON.stringify(runningReq));
  await h.writeOpfs(`.pinproof/requests/${runName}`, JSON.stringify(runningReq));
  await until(async () => (await send2.getAttribute('aria-label')) === 'claude 진행 보기');
  if ((await live2.count()) === 0) await send2.click();
  await until(async () => (await live2.getByText('시작하는 중입니다.').count()) === 1);
  await live2.getByRole('button', { name: '멈추기' }).click();
  c.check(await noticed('멈추는 중입니다'), 'agent-stop-running: 멈추는 중이라는 알림');
  const exited = await until(async () => agentProc.exitCode !== null || agentProc.signalCode !== null, 5000);
  c.check(exited && agentProc.signalCode === 'SIGTERM', `agent-stop-running: 호스트가 에이전트 프로세스를 끝냈다 (${agentProc.signalCode})`);
  const marked = JSON.parse(fs.readFileSync(diskFile(runName), 'utf8'));
  c.check(Boolean(marked.stoppedAt) && marked.state === 'running', 'agent-stop-running: 요청에 멈춤 표시를 남기고, 끝내는 것은 러너에 맡긴다');
  if (!exited) agentProc.kill();
} catch (e) {
  c.fail(`예외: ${e.message}`);
  await h.snap('error').catch(() => {});
} finally {
  const pid = runnerPid();
  if (pid) process.kill(pid, 'SIGTERM');
  await h.close();
  fs.rmSync(work, { recursive: true, force: true });
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;
