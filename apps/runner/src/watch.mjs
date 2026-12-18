// watch: 터미널에서 요청 하나의 진행을 실시간으로 보여 준다(패널의 [터미널에서 열기] 가 새 창으로 켠다).
// 처리 중에 Ctrl+C 를 누르면 헤드리스 에이전트를 멈추고(handoff), 같은 세션을 대화형으로 열어 사용자가 직접 지시한다.
// 끝난 요청이면 진행을 다 보여 준 뒤 Enter 로 같은 세션을 이어 연다.
import { BRAND } from '../../../packages/shared/src/brand.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { progressLine } from '../../../packages/shared/src/agentLog.mjs';
import { REQUESTS_DIR } from './protocol.mjs';
import { loadConfig } from './runner.mjs';

const NOTES_DIR = '.pinproof';
export const REQUEST_ID = /^[\w-]{1,80}$/;
const FINISHED = new Set(['done', 'incomplete', 'failed']);

export const requestPath = (root, id) => path.join(root, NOTES_DIR, REQUESTS_DIR, `${id}.json`);

export function readRequest(root, id) {
  try {
    return JSON.parse(fs.readFileSync(requestPath(root, id), 'utf8'));
  } catch {
    return null;
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function writeRequest(root, id, request) {
  const file = requestPath(root, id);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(request, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/**
 * 패널의 [멈추기]: 요청을 멈춘다. 끝날 때까지 기다리지 않는다(패널은 요청 파일로 결과를 본다).
 * 차례를 기다리던 요청은 바로 멈춤으로 끝내고, 처리 중이면 멈춤 표시를 남기고 에이전트를 끝낸다.
 * 러너는 이 표시를 보고 실패 대신 미완료(모두 완료됐으면 완료)로 끝낸다. 멈출 수 없으면 이유를 돌려준다.
 */
export function stopRequest(root, id, now = new Date()) {
  const request = readRequest(root, id);
  if (!request) return '요청 파일이 없습니다.';
  const at = now.toISOString();
  if (request.state === 'queued') {
    writeRequest(root, id, { ...request, state: 'incomplete', stopped: true, stoppedAt: at, finishedAt: at, completed: [], incomplete: request.items });
    return null;
  }
  if (request.state !== 'running') return null;
  if (!Number.isInteger(request.agentPid)) return '에이전트를 시작하는 중입니다. 잠시 뒤 다시 멈추세요.';
  writeRequest(root, id, { ...request, stoppedAt: at });
  try {
    process.kill(request.agentPid, 'SIGTERM');
  } catch {
    /* 이미 끝났다 */
  }
  return null;
}

/**
 * 처리 중인 에이전트를 멈추고 요청에 넘김 표시를 남긴다. 러너는 이 표시를 보고 실패 대신 미완료로 끝낸다.
 * 러너가 요청을 끝낼 때까지(또는 timeoutMs) 기다린다. 멈출 수 없으면 이유를 돌려준다.
 */
export async function handoff(root, id, { timeoutMs = 15000 } = {}) {
  const request = readRequest(root, id);
  if (!request) return '요청 파일이 없습니다.';
  if (request.state !== 'running') return null;
  if (!Number.isInteger(request.agentPid)) return '이 요청은 에이전트 pid 가 없어 멈출 수 없습니다(러너를 갱신하세요).';
  writeRequest(root, id, { ...request, handoffAt: new Date().toISOString() });
  try {
    process.kill(request.agentPid, 'SIGTERM');
  } catch {
    /* 이미 끝났다 */
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (FINISHED.has(readRequest(root, id)?.state) && !alive(request.agentPid)) return null;
    await sleep(200);
  }
  return alive(request.agentPid) ? '에이전트가 멈추지 않았습니다.' : null;
}

/** 진행 한 줄을 터미널 글로 */
export function formatLine(line) {
  const label = { start: '시작', say: '말', error: '오류', end: '끝', raw: '' }[line.kind];
  if (line.kind === 'tool') return `  [${line.tool}] ${line.text}`;
  return label ? `[${label}] ${line.text}` : line.text;
}

/** 사용자가 이 세션을 대화형으로 이어 여는 명령(설정의 open) */
function openArgs(request) {
  const agent = loadConfig().agents[request.agent];
  if (!agent?.open?.length || !request.sessionId) return null;
  return agent.open.map((a) => a.replaceAll('{sessionId}', request.sessionId));
}

function openSession(root, request, out) {
  const args = openArgs(request);
  if (!args) {
    out.write(`이 에이전트(${request.agent ?? '?'})는 세션을 이어 여는 명령(open)이 없습니다.\n`);
    return 1;
  }
  out.write(`\n$ ${args.join(' ')}\n\n`);
  // 대화형 에이전트가 Ctrl+C 를 받는다. watch 는 그동안 꺼지지 않고 기다린다
  const ignore = () => {};
  process.on('SIGINT', ignore);
  const result = spawnSync(args[0], args.slice(1), { cwd: root, stdio: 'inherit', env: process.env });
  process.off('SIGINT', ignore);
  if (result.error) out.write(`실행하지 못했습니다: ${result.error.message}\n`);
  return result.status ?? 1;
}

/** 로그 파일을 따라가며 새 줄을 쓴다. 읽은 위치를 돌려준다 */
function follow(file, offset, carry, out) {
  let size;
  try {
    size = fs.statSync(file).size;
  } catch {
    return { offset, carry };
  }
  if (size <= offset) return { offset, carry };
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(size - offset);
  fs.readSync(fd, buf, 0, buf.length, offset);
  fs.closeSync(fd);
  const text = carry + buf.toString('utf8');
  const rows = text.split('\n');
  const rest = rows.pop() ?? '';
  for (const row of rows) for (const line of progressLine(row, 2000) ?? []) out.write(`${formatLine(line)}\n`);
  return { offset: size, carry: rest };
}

/**
 * watch 명령 본체. 사람이 터미널에서 쓴다.
 * @param {string} root 프로젝트 폴더
 * @param {string} id 요청 id
 */
export async function watchCommand(root, id, { out = process.stdout, input = process.stdin, poll = 500 } = {}) {
  if (!root || !id || !REQUEST_ID.test(id)) throw new Error('사용법: watch <프로젝트 폴더> <요청 id>');
  root = path.resolve(root);
  let request = readRequest(root, id);
  if (!request) throw new Error(`요청이 없습니다: ${requestPath(root, id)}`);
  out.write(`${BRAND} · ${path.basename(root)} · ${request.category ?? '항목'} (${request.items.join(', ')})\n`);

  let stopping = false;
  const onSigint = () => {
    if (stopping) return;
    stopping = true;
  };
  process.on('SIGINT', onSigint);

  let offset = 0;
  let carry = '';
  let announced = '';
  for (;;) {
    request = readRequest(root, id) ?? request;
    if (request.state === 'queued' && announced !== 'queued') {
      out.write('차례를 기다리는 중입니다. 앞 요청이 끝나면 시작합니다.\n');
      announced = 'queued';
    }
    if (request.state === 'running' && announced !== 'running') {
      out.write(`${request.agent ?? '에이전트'}가 처리하고 있습니다. Ctrl+C: 멈추고 직접 지시하기\n\n`);
      announced = 'running';
    }
    if (request.log) ({ offset, carry } = follow(path.join(root, NOTES_DIR, request.log), offset, carry, out));
    if (FINISHED.has(request.state)) break;
    if (stopping) {
      if (request.state !== 'running') {
        process.off('SIGINT', onSigint);
        return 0;
      }
      out.write('\n멈추는 중입니다…\n');
      const problem = await handoff(root, id);
      if (problem) {
        out.write(`${problem}\n`);
        process.off('SIGINT', onSigint);
        return 1;
      }
      process.off('SIGINT', onSigint);
      request = readRequest(root, id) ?? request;
      out.write('멈췄습니다. 같은 세션을 대화형으로 엽니다. 이어서 지시하세요.\n');
      return openSession(root, request, out);
    }
    await sleep(poll);
  }
  process.off('SIGINT', onSigint);
  if (request.log) follow(path.join(root, NOTES_DIR, request.log), offset, carry + '\n', out);

  const label = { done: '완료', incomplete: '미완료', failed: '실패' }[request.state];
  out.write(`\n처리 ${label}${request.handedOff ? ' (터미널로 넘김)' : request.stopped ? ' (패널에서 멈춤)' : ''}${request.error ? ` · ${request.error}` : ''}\n`);
  if (request.incomplete?.length) out.write(`완료되지 않은 항목: ${request.incomplete.join(', ')}\n`);
  if (!openArgs(request) || !input.isTTY) return 0;
  const rl = readline.createInterface({ input, output: out });
  const go = await new Promise((resolve) => {
    rl.on('SIGINT', () => resolve(false));
    rl.on('close', () => resolve(false));
    rl.question('\nEnter: 이 세션을 이어 열기 · Ctrl+C: 닫기 ', () => resolve(true));
  });
  rl.close();
  return go ? openSession(root, request, out) : 0;
}
