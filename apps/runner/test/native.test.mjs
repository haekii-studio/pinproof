import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-native-test-'));
process.env.PINPROOF_RUNNER_HOME = path.join(tmp, 'home');
const search = path.join(tmp, 'search');
process.env.PINPROOF_SEARCH_ROOT = search;
const { decodeMessage, encodeMessage, findProject, handle, installHost, runnerPid } = await import('../src/native.mjs');
const { linkProject, loadConfig } = await import('../src/runner.mjs');
const HOST = fileURLToPath(new URL('../bin/pinproof-native-host.mjs', import.meta.url));

const ID = '6f1c2d3e-4b5a-4c6d-8e7f-001122334455';
const OTHER = '6f1c2d3e-4b5a-4c6d-8e7f-999999999999';

/** search 아래에 .pinproof/runner/project-id 를 가진 폴더를 만든다 */
const project = (rel, id = ID) => {
  const dir = path.join(search, rel);
  fs.mkdirSync(path.join(dir, '.pinproof', 'runner'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.pinproof', 'runner', 'project-id'), `${id}\n`);
  return dir;
};

const stopRunner = async () => {
  const pid = runnerPid();
  if (!pid) return;
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 50 && runnerPid(); i++) await new Promise((r) => setTimeout(r, 50));
};

/** 켠 러너가 lock 을 쓸 때까지 기다린다. 기다리지 않으면 stopRunner 가 못 보고 지나쳐, 뒤 테스트의 폴더 정리와 겹친다 */
const runnerStarted = async () => {
  for (let i = 0; i < 60 && !runnerPid(); i++) await new Promise((r) => setTimeout(r, 50));
};

beforeEach(async () => {
  await stopRunner();
  fs.rmSync(process.env.PINPROOF_RUNNER_HOME, { recursive: true, force: true });
  fs.rmSync(search, { recursive: true, force: true });
  fs.mkdirSync(search, { recursive: true });
});
after(async () => {
  await stopRunner();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('메시지 틀: 4바이트 길이 + JSON, 덜 들어온 버퍼는 기다린다', () => {
  const bytes = encodeMessage({ type: 'hello', 한글: '값' });
  assert.equal(bytes.readUInt32LE(0), bytes.length - 4);
  assert.equal(decodeMessage(bytes.subarray(0, 3)), null);
  assert.equal(decodeMessage(bytes.subarray(0, bytes.length - 1)), null);
  assert.deepEqual(decodeMessage(bytes).message, { type: 'hello', 한글: '값' });
});

test('프로젝트 표시로 폴더를 찾는다. 숨김 폴더 · node_modules 는 보지 않는다', () => {
  project('node_modules/pkg');
  project('.cache/copy');
  project('work/other-app', OTHER);
  const want = project('work/clients/my-app');
  assert.equal(findProject(ID), want);
  assert.equal(findProject(ID, { maxDepth: 2 }), null);
  assert.equal(findProject('6f1c2d3e-0000-0000-0000-000000000000'), null);
});

test('macOS 가 허용을 묻는 폴더(Documents 등)는 다른 곳을 다 본 뒤에 본다', () => {
  project('Documents/my-app');
  const want = project('dev/deep/er/my-app');
  assert.equal(findProject(ID), want);
  fs.rmSync(path.join(search, 'dev'), { recursive: true });
  assert.equal(findProject(ID), path.join(search, 'Documents/my-app'));
});

test('hello: 연결하지 않은 프로젝트는 linked=false 이고, 연결한 프로젝트가 없으면 러너를 켜지 않는다', () => {
  const reply = handle({ type: 'hello', projectId: ID });
  assert.equal(reply.ok, true);
  assert.equal(reply.linked, false);
  assert.equal(reply.protocol, 2);
  assert.equal(runnerPid(), null);
});

test('link: 디스크에서 찾아 연결하고 러너를 켠다. 다음 hello 는 linked=true', async () => {
  const dir = project('work/my-app');
  const reply = handle({ type: 'link', projectId: ID, folderName: 'my-app' });
  assert.deepEqual([reply.ok, reply.linked, reply.path], [true, true, dir]);
  assert.deepEqual(loadConfig().projects, [dir]);
  await runnerStarted();
  assert.ok(runnerPid(), '러너가 켜져야 한다');
  // 러너가 연결 표시를 쓴다
  const status = path.join(dir, '.pinproof', 'runner', 'status.json');
  for (let i = 0; i < 60 && !fs.existsSync(status); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(status));
  assert.equal(handle({ type: 'hello', projectId: ID }).linked, true);
});

test('link: 못 찾으면 폴더 선택 창으로 묻고, 다른 폴더를 고르면 연결하지 않는다', async () => {
  const elsewhere = path.join(tmp, 'elsewhere', 'my-app');
  fs.mkdirSync(path.join(elsewhere, '.pinproof', 'runner'), { recursive: true });
  fs.writeFileSync(path.join(elsewhere, '.pinproof', 'runner', 'project-id'), ID);
  const wrong = project('wrong', OTHER);

  const cancelled = handle({ type: 'link', projectId: ID, folderName: 'my-app' }, { chooseFolder: () => null });
  assert.deepEqual([cancelled.ok, cancelled.cancelled], [false, true]);
  const mismatch = handle({ type: 'link', projectId: ID, folderName: 'my-app' }, { chooseFolder: () => wrong });
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error, /아닙니다/);
  assert.deepEqual(loadConfig().projects, []);

  const chosen = handle({ type: 'link', projectId: ID, folderName: 'my-app' }, { chooseFolder: () => elsewhere });
  assert.deepEqual([chosen.ok, chosen.path], [true, elsewhere]);
  await runnerStarted();
  assert.ok(runnerPid(), '러너가 켜져야 한다');
});

test('형식이 맞지 않는 요청은 거절한다', () => {
  assert.equal(handle({ type: 'link', projectId: '../../etc', folderName: 'x' }).ok, false);
  assert.equal(handle({ type: 'run', projectId: ID }).ok, false);
});

test('install-host: Chrome 등록 파일과 실행 파일을 쓰고, 실제 호스트가 메시지에 답한다', async () => {
  const dir = path.join(tmp, 'profile', 'NativeMessagingHosts');
  const { launcher } = installHost({ dirs: [dir] });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'dev.pinproof.runner.json'), 'utf8'));
  assert.equal(manifest.path, launcher);
  assert.equal(manifest.type, 'stdio');
  assert.deepEqual(manifest.allowed_origins, ['chrome-extension://cjhefepniacmcgnhmfheajiiehbbiclo/']);
  const script = fs.readFileSync(launcher, 'utf8');
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.ok(script.includes(HOST));

  // Chrome 처럼 실행 파일을 켜고 메시지 하나를 보낸다
  const child = spawn(launcher, ['chrome-extension://cjhefepniacmcgnhmfheajiiehbbiclo/'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const chunks = [];
  child.stdout.on('data', (c) => chunks.push(c));
  child.stdin.write(encodeMessage({ type: 'hello', projectId: ID }));
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0);
  const reply = decodeMessage(Buffer.concat(chunks));
  assert.equal(reply.message.ok, true);
  assert.equal(reply.message.linked, false);
  assert.equal(reply.rest.length, 0, '답 말고 다른 출력이 없어야 한다');
});

test('open: 연결한 프로젝트의 요청을 터미널 새 창의 watch 로 연다', () => {
  const dir = project('app');
  fs.mkdirSync(path.join(dir, '.pinproof', 'requests'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.pinproof', 'requests', 'r1.json'), '{}');
  const opened = [];
  const openTerminal = (script) => opened.push(script);
  assert.match(handle({ type: 'open', projectId: ID, requestId: 'r1' }, { openTerminal }).error, /연결되지 않은 폴더/);
  linkProject(dir);
  assert.match(handle({ type: 'open', projectId: ID, requestId: '../r1' }, { openTerminal }).error, /요청 id/);
  assert.match(handle({ type: 'open', projectId: ID, requestId: 'r2' }, { openTerminal }).error, /요청 파일이 없습니다/);
  assert.equal(opened.length, 0);
  const reply = handle({ type: 'open', projectId: ID, requestId: 'r1' }, { openTerminal });
  assert.equal(reply.ok, true);
  assert.equal(opened.length, 1);
  const script = fs.readFileSync(opened[0], 'utf8');
  assert.match(script, /^#!\/bin\/sh/);
  assert.ok(script.includes(`watch '${dir}' 'r1'`), script);
  assert.ok(fs.statSync(opened[0]).mode & 0o100, '실행할 수 있다');
});

test('stop: 연결한 프로젝트의 기다리던 요청을 멈춤으로 끝내고, 잘못된 메시지는 거절한다', () => {
  const dir = project('app');
  fs.mkdirSync(path.join(dir, '.pinproof', 'requests'), { recursive: true });
  const file = path.join(dir, '.pinproof', 'requests', 'r1.json');
  fs.writeFileSync(file, JSON.stringify({ protocol: 2, id: 'r1', createdAt: '2026-12-18T00:00:00.000Z', items: ['013.md'], state: 'queued' }));
  assert.match(handle({ type: 'stop', projectId: ID, requestId: 'r1' }).error, /연결되지 않은 폴더/);
  linkProject(dir);
  assert.match(handle({ type: 'stop', projectId: ID, requestId: '../r1' }).error, /요청 id/);
  assert.match(handle({ type: 'stop', projectId: ID, requestId: 'r2' }).error, /요청 파일이 없습니다/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).state, 'queued');
  assert.equal(handle({ type: 'stop', projectId: ID, requestId: 'r1' }).ok, true);
  const request = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(request.state, 'incomplete');
  assert.equal(request.stopped, true);
});

test('launch: 터미널은 프로젝트 폴더에서 대화형 claude 를 프롬프트와 함께, Claude 앱은 새 Code 세션 링크로 연다', () => {
  const dir = project('app');
  fs.mkdirSync(path.join(dir, '.pinproof', 'items'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.pinproof', 'items', '013.md'), '---\nstatus: 대기\n---\n');
  linkProject(dir);
  const opened = [];
  const urls = [];
  const options = { openTerminal: (s) => opened.push(s), openUrl: (u) => urls.push(u) };
  const send = (extra) => handle({ type: 'launch', projectId: ID, items: ['013.md'], category: 'UI·UX 개선', ...extra }, options);
  assert.match(send({ target: 'cloud' }).error, /보내는 곳/);
  assert.match(send({ target: 'terminal', items: ['../../x'] }).error, /항목 파일 이름/);
  assert.match(send({ target: 'terminal', items: ['099.md'] }).error, /항목 파일이 없습니다/);
  assert.match(send({ target: 'desktop', category: '버그\n딴 지시' }).error, /카테고리/);
  assert.equal(opened.length + urls.length, 0);

  assert.equal(send({ target: 'terminal' }).ok, true);
  const script = fs.readFileSync(opened[0], 'utf8');
  assert.ok(script.includes(`cd '${dir}'`), script);
  assert.match(script, /exec 'claude' '`\.pinproof\/WORKFLOW\.md` 절차대로 "UI·UX 개선" 카테고리의 아래 항목 1건을 처리해줘/);

  assert.equal(send({ target: 'desktop' }).ok, true);
  const url = new URL(urls[0]);
  assert.equal(`${url.protocol}//${url.host}${url.pathname}`, 'claude://code/new');
  assert.equal(url.searchParams.get('folder'), dir);
  assert.match(url.searchParams.get('q'), /- `\.pinproof\/items\/013\.md`/);
});

test('open app=desktop: 끝난 요청의 세션을 claude --desktop --resume 으로 열고, 처리 중이면 거절한다', () => {
  const dir = project('app');
  fs.mkdirSync(path.join(dir, '.pinproof', 'requests'), { recursive: true });
  const write = (state) => fs.writeFileSync(path.join(dir, '.pinproof', 'requests', 'r1.json'), JSON.stringify({ id: 'r1', agent: 'claude', sessionId: 'S1', state }));
  linkProject(dir);
  const ran = [];
  const options = { runDetached: (root, args) => ran.push({ root, args }) };
  write('running');
  assert.match(handle({ type: 'open', projectId: ID, requestId: 'r1', app: 'desktop' }, options).error, /처리 중인 세션/);
  write('incomplete');
  assert.equal(handle({ type: 'open', projectId: ID, requestId: 'r1', app: 'desktop' }, options).ok, true);
  assert.deepEqual(ran, [{ root: dir, args: ['claude', '--desktop', '--resume', 'S1'] }]);
});
