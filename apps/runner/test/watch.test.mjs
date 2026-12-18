import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-watch-test-'));
process.env.PINPROOF_RUNNER_HOME = path.join(tmp, 'home');
const { createRunner, linkProject, loadConfig, saveConfig } = await import('../src/runner.mjs');
const { handoff, stopRequest, watchCommand, readRequest } = await import('../src/watch.mjs');
const FAKE = fileURLToPath(new URL('./fake-agent.mjs', import.meta.url));

let project;
let n = 0;
beforeEach(() => {
  fs.rmSync(process.env.PINPROOF_RUNNER_HOME, { recursive: true, force: true });
  project = path.join(tmp, `app-${++n}`);
  fs.mkdirSync(path.join(project, '.pinproof', 'items'), { recursive: true });
  fs.mkdirSync(path.join(project, '.pinproof', 'requests'), { recursive: true });
  fs.writeFileSync(path.join(project, '.pinproof', 'items', '013.md'), '---\nid: 13\nstatus: 대기\n---\n');
  linkProject(project);
  const config = loadConfig();
  config.agents.fake = {
    start: [process.execPath, FAKE, 'start', '{sessionId}', '{prompt}'],
    resume: [process.execPath, FAKE, 'resume', '{sessionId}', '{prompt}'],
    open: [process.execPath, '-e', 'process.exit(0)', '{sessionId}'],
  };
  config.agent = 'fake';
  saveConfig(config);
  process.env.FAKE_AGENT_STREAM = '1';
  delete process.env.FAKE_AGENT_SLEEP;
  delete process.env.FAKE_AGENT_COMPLETE;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const req = (id) =>
  fs.writeFileSync(
    path.join(project, '.pinproof', 'requests', `${id}.json`),
    JSON.stringify({ protocol: 2, id, createdAt: '2026-12-17T00:00:01.000Z', category: 'UI·UX 개선', items: ['013.md'], state: 'queued' }),
  );
const sink = () => {
  let text = '';
  const out = new Writable({ write(chunk, _e, cb) { text += chunk; cb(); } });
  return { out, text: () => text };
};
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

test('stream-json 로그를 진행 줄로 보여 주고, 결과의 말을 요청에 남긴다', async () => {
  process.env.FAKE_AGENT_COMPLETE = '013.md';
  process.env.FAKE_AGENT_SAY = '고쳤습니다.';
  req('r1');
  await createRunner().tick();
  const done = readRequest(project, 'r1');
  assert.equal(done.state, 'done');
  assert.equal(done.message, '고쳤습니다.', 'message 는 로그 끝이 아니라 result 이벤트의 글이다');
  const { out, text } = sink();
  assert.equal(await watchCommand(project, 'r1', { out, input: { isTTY: false }, poll: 20 }), 0);
  assert.match(text(), /\[시작\] 시작 · fake-model/);
  assert.match(text(), /\[말\] 항목을 읽겠습니다\./);
  assert.match(text(), /\[Read\] \.pinproof\/items\/013\.md/);
  assert.match(text(), /처리 완료/);
});

test('처리 중에 멈추면 에이전트를 끝내고 요청을 실패가 아니라 미완료(터미널로 넘김)로 남긴다', async () => {
  process.env.FAKE_AGENT_SLEEP = '30000';
  req('r1');
  const running = createRunner().tick();
  assert.ok(await until(() => Number.isInteger(readRequest(project, 'r1')?.agentPid)), '처리 중 요청에 에이전트 pid 가 있다');
  const pid = readRequest(project, 'r1').agentPid;
  assert.equal(await handoff(project, 'r1'), null);
  await running;
  const request = readRequest(project, 'r1');
  assert.equal(request.state, 'incomplete');
  assert.equal(request.handedOff, true);
  assert.ok(request.handoffAt);
  assert.equal(request.error, undefined);
  assert.throws(() => process.kill(pid, 0), '에이전트 프로세스가 끝났다');
  const session = JSON.parse(fs.readFileSync(path.join(project, '.pinproof', 'runner', 'session.json'), 'utf8'));
  assert.equal(session.sessionId, request.sessionId, '넘긴 세션은 다음 요청이 이어 간다');
});

test('패널에서 멈추면 에이전트를 끝내고 요청을 실패가 아니라 미완료(멈춤)로 남긴다', async () => {
  process.env.FAKE_AGENT_SLEEP = '30000';
  req('r1');
  const running = createRunner().tick();
  assert.ok(await until(() => Number.isInteger(readRequest(project, 'r1')?.agentPid)));
  const pid = readRequest(project, 'r1').agentPid;
  assert.equal(stopRequest(project, 'r1'), null, '기다리지 않고 바로 돌아온다');
  await running;
  const request = readRequest(project, 'r1');
  assert.equal(request.state, 'incomplete');
  assert.equal(request.stopped, true);
  assert.ok(request.stoppedAt);
  assert.equal(request.handedOff, undefined);
  assert.equal(request.error, undefined);
  assert.deepEqual(request.incomplete, ['013.md']);
  assert.throws(() => process.kill(pid, 0), '에이전트 프로세스가 끝났다');
  const { out, text } = sink();
  await watchCommand(project, 'r1', { out, input: { isTTY: false }, poll: 20 });
  assert.match(text(), /처리 미완료 \(패널에서 멈춤\)/);
});

test('차례를 기다리던 요청을 멈추면 시작하지 않고 멈춤으로 끝낸다', async () => {
  req('r1');
  assert.equal(stopRequest(project, 'r1'), null);
  const stopped = readRequest(project, 'r1');
  assert.equal(stopped.state, 'incomplete');
  assert.equal(stopped.stopped, true);
  assert.deepEqual(stopped.incomplete, ['013.md']);
  await createRunner().tick();
  assert.equal(readRequest(project, 'r1').state, 'incomplete', '러너가 다시 맡지 않는다');
  assert.equal(fs.existsSync(path.join(project, '.pinproof', 'fake-agent-calls.jsonl')), false, '에이전트를 실행하지 않았다');
});

test('끝난 요청을 멈추면 아무것도 바꾸지 않고, 없는 요청은 이유를 돌려준다', async () => {
  process.env.FAKE_AGENT_COMPLETE = '013.md';
  req('r1');
  await createRunner().tick();
  const before = fs.readFileSync(path.join(project, '.pinproof', 'requests', 'r1.json'), 'utf8');
  assert.equal(stopRequest(project, 'r1'), null);
  assert.equal(fs.readFileSync(path.join(project, '.pinproof', 'requests', 'r1.json'), 'utf8'), before);
  assert.match(stopRequest(project, 'nope'), /요청 파일이 없습니다/);
});

test('끝난 요청은 멈출 것이 없고, 형식이 틀린 id 는 거절한다', async () => {
  req('r1');
  await createRunner().tick();
  assert.equal(await handoff(project, 'r1'), null);
  await assert.rejects(watchCommand(project, '../x'), /사용법/);
});

test('watch 에서 Ctrl+C 를 누르면 멈추고 같은 세션을 대화형 명령(open)으로 연다', async () => {
  process.env.FAKE_AGENT_SLEEP = '30000';
  req('r1');
  const running = createRunner().tick();
  assert.ok(await until(() => Number.isInteger(readRequest(project, 'r1')?.agentPid)));
  const { out, text } = sink();
  const watching = watchCommand(project, 'r1', { out, input: { isTTY: false }, poll: 20 });
  assert.ok(await until(() => text().includes('[Read]')), '처리 중 진행이 보인다');
  process.emit('SIGINT');
  assert.equal(await watching, 0, 'open 명령(가짜)이 0 으로 끝난다');
  await running;
  assert.match(text(), /멈췄습니다/);
  assert.ok(text().includes(`-e process.exit(0) ${readRequest(project, 'r1').sessionId}`), '같은 세션 id 로 open 명령을 실행했다');
  assert.equal(readRequest(project, 'r1').state, 'incomplete');
});
