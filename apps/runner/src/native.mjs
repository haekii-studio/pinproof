// Chrome Native Messaging 호스트: 패널이 chrome.runtime.sendNativeMessage 로 부르면 Chrome 이 이 프로그램을 켠다.
// 하는 일은 네 가지뿐이다. (1) hello: 러너가 꺼져 있으면 켜고, 이 프로젝트가 연결되어 있는지 알려 준다.
// (2) link: 패널이 고른 폴더를 디스크에서 찾아 러너에 연결한다. (3) open: 요청 하나를 터미널 새 창의 watch 로(또는 그 세션을 Claude 앱으로) 연다.
// (4) launch: 보내는 곳이 터미널 · Claude 앱일 때, 항목 목록으로 만든 프롬프트로 새 대화형 세션을 연다.
// 요청 처리는 늘 그렇듯 러너(start)가 .pinproof/ 파일로 한다.
// 네트워크를 쓰지 않는다.
import { BRAND } from '../../../packages/shared/src/brand.mjs';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSION_ID, NATIVE_HOST, PROJECT_ID_FILE, RUNNER_DIR, RUNNER_PROTOCOL } from './protocol.mjs';
import { checkRequest, linkProject, loadConfig, promptFor, runnerHome, VERSION } from './runner.mjs';
import { RUNNER_PROTOCOL as PROTOCOL } from './protocol.mjs';
import { REQUEST_ID, requestPath, stopRequest } from './watch.mjs';

const NOTES_DIR = '.pinproof';
const RUNNER_BIN = fileURLToPath(new URL('../bin/pinproof-runner.mjs', import.meta.url));
const HOST_BIN = fileURLToPath(new URL('../bin/pinproof-native-host.mjs', import.meta.url));
/** 프로젝트 표시 값의 모양. 패널이 crypto.randomUUID() 로 만든다 */
const PROJECT_ID = /^[0-9a-f-]{16,64}$/;

// ---------- 메시지 틀: 4바이트 길이(호스트 바이트 순서 = 리틀 엔디언) + UTF-8 JSON ----------

export function encodeMessage(value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length, 0);
  return Buffer.concat([head, body]);
}

/** 버퍼에 메시지가 다 들어왔으면 { message, rest }, 아니면 null */
export function decodeMessage(buffer) {
  if (buffer.length < 4) return null;
  const size = buffer.readUInt32LE(0);
  if (buffer.length < 4 + size) return null;
  return { message: JSON.parse(buffer.subarray(4, 4 + size).toString('utf8')), rest: buffer.subarray(4 + size) };
}

// ---------- 프로젝트 찾기 ----------

const readId = (dir) => {
  try {
    return fs.readFileSync(path.join(dir, NOTES_DIR, RUNNER_DIR, PROJECT_ID_FILE), 'utf8').trim();
  } catch {
    return null;
  }
};

/** 연결해 둔 프로젝트 가운데 이 표시를 가진 폴더 */
export function linkedPath(projectId) {
  return loadConfig().projects.find((p) => readId(p) === projectId) ?? null;
}

/** 내려가지 않는 폴더: 숨김 폴더, 의존성, 시스템 · 미디어 보관함 */
const SKIP = new Set(['node_modules', 'Library', 'Applications', 'Pictures', 'Music', 'Movies', 'Public', 'vendor', 'dist', 'build', 'target']);
/** macOS 가 접근할 때 허용을 묻는 폴더. 다른 곳을 다 본 뒤에 들어간다 */
const PROTECTED = new Set(['Desktop', 'Documents', 'Downloads']);

/**
 * searchRoot 아래에서 .pinproof/runner/project-id 가 projectId 인 폴더를 찾는다(얕은 곳부터).
 * 이미 연결한 프로젝트 옆 폴더를 먼저 보고, macOS 가 허용을 묻는 폴더는 마지막에 본다. 못 찾으면 null.
 */
export function findProject(projectId, { searchRoot = process.env.PINPROOF_SEARCH_ROOT || os.homedir(), maxDepth = 6, timeoutMs = 8000, hints = [] } = {}) {
  const deadline = Date.now() + timeoutMs;
  const seen = new Set();
  const search = (starts) => {
    let level = starts.map((dir) => ({ dir, depth: 0 }));
    while (level.length) {
      const next = [];
      for (const { dir, depth } of level) {
        if (Date.now() > deadline) return null;
        if (seen.has(dir)) continue;
        seen.add(dir);
        let entries;
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          continue;
        }
        if (entries.some((e) => e.name === NOTES_DIR && e.isDirectory()) && readId(dir) === projectId) return dir;
        if (depth >= maxDepth) continue;
        for (const e of entries) {
          if (!e.isDirectory() || e.name.startsWith('.') || SKIP.has(e.name)) continue;
          if (dir === searchRoot && PROTECTED.has(e.name)) continue;
          next.push({ dir: path.join(dir, e.name), depth: depth + 1 });
        }
      }
      level = next;
    }
    return null;
  };
  const near = [...new Set(hints.map((p) => path.dirname(p)))].filter((p) => p.startsWith(searchRoot));
  return (
    search(near) ??
    search([searchRoot]) ??
    search([...PROTECTED].map((name) => path.join(searchRoot, name)).filter((p) => fs.existsSync(p)))
  );
}

/** macOS 폴더 선택 창. 취소하면 null */
function chooseFolder(folderName) {
  if (process.platform !== 'darwin') return undefined;
  const prompt = `${BRAND} 에이전트 연결: "${folderName}" 폴더를 골라 주세요.`.replaceAll('"', '\\"');
  try {
    const out = execFileSync('osascript', ['-e', 'activate', '-e', `POSIX path of (choose folder with prompt "${prompt}")`], { encoding: 'utf8' });
    return out.trim().replace(/\/$/, '');
  } catch {
    return null;
  }
}

// ---------- 러너 켜기 ----------

/** 러너(start)가 떠 있는지. runner.lock 의 pid 로 본다 */
export function runnerPid() {
  try {
    const pid = Number(fs.readFileSync(path.join(runnerHome(), 'runner.lock'), 'utf8'));
    if (!Number.isInteger(pid)) return null;
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
}

/** 연결한 프로젝트가 있는데 러너가 꺼져 있으면 Chrome 과 떨어진 프로세스로 켠다 */
export function ensureRunner() {
  if (runnerPid() || loadConfig().projects.length === 0) return false;
  fs.mkdirSync(runnerHome(), { recursive: true });
  const out = fs.openSync(path.join(runnerHome(), 'runner.log'), 'a');
  const child = spawn(process.execPath, [RUNNER_BIN, 'start'], { detached: true, stdio: ['ignore', out, out], env: process.env });
  child.unref();
  fs.closeSync(out);
  return true;
}

// ---------- 터미널 열기 ----------

const shell = (s) => `'${String(s).replaceAll("'", `'\\''`)}'`;

/** 터미널 창에서 실행할 스크립트(~/.pinproof/terminal/<요청>.command). 지금 node 와 PATH 로 watch 를 켠다 */
export function writeWatchScript(root, requestId) {
  const dir = path.join(runnerHome(), 'terminal');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${requestId}.command`);
  const env = ['PATH', 'PINPROOF_RUNNER_HOME'].filter((k) => process.env[k]).map((k) => `export ${k}=${shell(process.env[k])}`);
  const body = ['#!/bin/sh', ...env, `cd ${shell(root)} || exit 1`, `${shell(process.execPath)} ${shell(RUNNER_BIN)} watch ${shell(root)} ${shell(requestId)}`, ''];
  fs.writeFileSync(file, body.join('\n'), { mode: 0o755 });
  fs.chmodSync(file, 0o755);
  return file;
}

/** 보내는 곳이 터미널일 때: 프로젝트 폴더에서 대화형 에이전트를 프롬프트와 함께 켜는 스크립트 */
export function writeLaunchScript(root, args) {
  const dir = path.join(runnerHome(), 'terminal');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `launch-${Date.now()}.command`);
  const env = ['PATH'].filter((k) => process.env[k]).map((k) => `export ${k}=${shell(process.env[k])}`);
  fs.writeFileSync(file, ['#!/bin/sh', ...env, `cd ${shell(root)} || exit 1`, `exec ${args.map(shell).join(' ')}`, ''].join('\n'), { mode: 0o755 });
  fs.chmodSync(file, 0o755);
  return file;
}

/** Claude 앱(Desktop)에서 새 Code 세션을 여는 링크. 폴더와 입력창의 프롬프트를 채운다 */
export function desktopLink(root, prompt) {
  return `claude://code/new?folder=${encodeURIComponent(root)}&q=${encodeURIComponent(prompt)}`;
}

/** 링크를 운영체제의 기본 앱으로 연다 */
export function openUrl(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'linux' ? 'xdg-open' : null;
  if (!cmd) throw new Error('이 운영체제에서는 Claude 앱을 열 수 없습니다.');
  spawn(cmd, [url], { detached: true, stdio: 'ignore' }).unref();
}

/** 에이전트 명령을 프로젝트 폴더에서 창 없이 켠다(claude --desktop 처럼 다른 앱을 열고 끝나는 명령) */
export function runDetached(root, args) {
  const out = fs.openSync(path.join(runnerHome(), 'desktop.log'), 'a');
  const child = spawn(args[0], args.slice(1), { cwd: root, detached: true, stdio: ['ignore', out, out], env: process.env });
  child.on('error', () => {});
  child.unref();
  fs.closeSync(out);
}

const onPath = (cmd) => (process.env.PATH ?? '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, cmd)));

/** 스크립트를 터미널 새 창으로 연다. macOS 는 Terminal, Linux 는 찾은 터미널 프로그램 */
export function openTerminal(script) {
  let cmd;
  let args;
  if (process.platform === 'darwin') {
    [cmd, args] = ['open', ['-a', 'Terminal', script]];
  } else if (process.platform === 'linux') {
    const found = [
      ['x-terminal-emulator', ['-e', script]],
      ['gnome-terminal', ['--', script]],
      ['konsole', ['-e', script]],
      ['xterm', ['-e', script]],
    ].find(([c]) => onPath(c));
    if (!found) throw new Error(`터미널 프로그램을 찾지 못했습니다. 직접 실행하세요: ${script}`);
    [cmd, args] = found;
  } else {
    throw new Error('이 운영체제에서는 터미널을 열 수 없습니다.');
  }
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

// ---------- 메시지 처리 ----------

export function handle(message, options = {}) {
  const ok = (extra) => ({ ok: true, version: VERSION, protocol: RUNNER_PROTOCOL, agent: loadConfig().agent, ...extra });
  const projectId = typeof message?.projectId === 'string' && PROJECT_ID.test(message.projectId) ? message.projectId : null;
  switch (message?.type) {
    case 'hello': {
      ensureRunner();
      const found = projectId ? linkedPath(projectId) : null;
      return ok({ linked: Boolean(found), ...(found ? { path: found } : {}) });
    }
    case 'link': {
      if (!projectId) return { ok: false, error: '프로젝트 표시가 올바르지 않습니다.' };
      const folderName = String(message.folderName ?? '');
      let found = linkedPath(projectId);
      if (!found) {
        found = findProject(projectId, { hints: loadConfig().projects, ...options });
        if (!found) {
          const chosen = (options.chooseFolder ?? chooseFolder)(folderName);
          if (chosen === null) return { ok: false, cancelled: true, error: '폴더 선택을 취소했습니다.' };
          if (chosen === undefined) return { ok: false, error: `"${folderName}" 폴더를 찾지 못했습니다. 터미널에서 "npm run runner -- link <폴더>" 로 연결하세요.` };
          if (readId(chosen) !== projectId) return { ok: false, error: `고른 폴더(${path.basename(chosen)})가 패널에 연결한 "${folderName}" 폴더가 아닙니다.` };
          found = chosen;
        }
        linkProject(found);
      }
      ensureRunner();
      return ok({ linked: true, path: found });
    }
    case 'open': {
      if (!projectId) return { ok: false, error: '프로젝트 표시가 올바르지 않습니다.' };
      const requestId = typeof message.requestId === 'string' && REQUEST_ID.test(message.requestId) ? message.requestId : null;
      if (!requestId) return { ok: false, error: '요청 id 가 올바르지 않습니다.' };
      const found = linkedPath(projectId);
      if (!found) return { ok: false, error: '에이전트에 연결되지 않은 폴더입니다.' };
      if (!fs.existsSync(requestPath(found, requestId))) return { ok: false, error: '요청 파일이 없습니다.' };
      if (message.app === 'desktop') {
        // 이어 열 세션은 요청 파일에서 읽는다(패널이 보낸 값을 믿지 않는다)
        const request = JSON.parse(fs.readFileSync(requestPath(found, requestId), 'utf8'));
        const agent = loadConfig().agents[request.agent];
        if (request.state === 'running' || request.state === 'queued') return { ok: false, error: '처리 중인 세션은 Claude 앱으로 옮길 수 없습니다. 끝나거나 멈춘 뒤에 여세요.' };
        if (!agent?.desktop?.length || typeof request.sessionId !== 'string') return { ok: false, error: '이 요청은 Claude 앱에서 이어 열 수 없습니다.' };
        (options.runDetached ?? runDetached)(found, agent.desktop.map((a) => a.replaceAll('{sessionId}', request.sessionId)));
        return ok({ linked: true, path: found });
      }
      (options.openTerminal ?? openTerminal)(writeWatchScript(found, requestId));
      return ok({ linked: true, path: found });
    }
    case 'stop': {
      if (!projectId) return { ok: false, error: '프로젝트 표시가 올바르지 않습니다.' };
      const requestId = typeof message.requestId === 'string' && REQUEST_ID.test(message.requestId) ? message.requestId : null;
      if (!requestId) return { ok: false, error: '요청 id 가 올바르지 않습니다.' };
      const found = linkedPath(projectId);
      if (!found) return { ok: false, error: '에이전트에 연결되지 않은 폴더입니다.' };
      const problem = stopRequest(found, requestId);
      return problem ? { ok: false, error: problem } : ok({ linked: true, path: found });
    }
    case 'launch': {
      if (!projectId) return { ok: false, error: '프로젝트 표시가 올바르지 않습니다.' };
      if (message.target !== 'terminal' && message.target !== 'desktop') return { ok: false, error: '보내는 곳이 올바르지 않습니다.' };
      const found = linkedPath(projectId);
      if (!found) return { ok: false, error: '에이전트에 연결되지 않은 폴더입니다.' };
      // 러너의 요청과 같은 검사: 항목 파일 이름과 카테고리만 받고, 프롬프트는 여기서 만든다
      const problem = checkRequest(found, { protocol: PROTOCOL, items: message.items, category: message.category });
      if (problem) return { ok: false, error: problem };
      const prompt = promptFor(message.items, message.category);
      if (message.target === 'desktop') {
        (options.openUrl ?? openUrl)(desktopLink(found, prompt));
      } else {
        const config = loadConfig();
        const template = config.agents[config.agent]?.interactive ?? config.agents.claude?.interactive;
        if (!template?.length) return { ok: false, error: `"${config.agent}" 에이전트에 대화형 실행 명령(interactive)이 없습니다.` };
        (options.openTerminal ?? openTerminal)(writeLaunchScript(found, template.map((a) => a.replaceAll('{prompt}', prompt))));
      }
      return ok({ linked: true, path: found });
    }
    default:
      return { ok: false, error: `모르는 요청입니다: ${message?.type}` };
  }
}

// ---------- 설치 ----------

/** 브라우저별 Native Messaging 등록 폴더. 그 브라우저의 사용자 폴더가 있는 것만 */
export function hostDirs() {
  const home = os.homedir();
  const bases =
    process.platform === 'darwin'
      ? ['Google/Chrome', 'Google/Chrome Beta', 'Google/Chrome Canary', 'Chromium'].map((b) => path.join(home, 'Library', 'Application Support', b))
      : process.platform === 'linux'
        ? ['google-chrome', 'google-chrome-beta', 'chromium'].map((b) => path.join(home, '.config', b))
        : [];
  return bases.filter((b) => fs.existsSync(b)).map((b) => path.join(b, 'NativeMessagingHosts'));
}


/**
 * Chrome 이 러너를 켤 수 있게 등록한다. 실행 파일(~/.pinproof/native-host.sh)은 지금 node 와 PATH 를 적어 둔다:
 * Chrome 이 켠 프로세스는 로그인 셸의 PATH 를 모르므로, 에이전트 CLI(claude 등)를 찾으려면 필요하다.
 * dirs 를 주면 그 폴더들에만 등록한다(테스트 · 다른 브라우저 프로필).
 */
export function installHost({ dirs = hostDirs(), extensionIds = [EXTENSION_ID] } = {}) {
  if (process.platform === 'win32') throw new Error('Windows 는 아직 지원하지 않습니다.');
  if (dirs.length === 0) throw new Error('Chrome 사용자 폴더를 찾지 못했습니다. Chrome 을 한 번 실행한 뒤 다시 하세요.');
  fs.mkdirSync(runnerHome(), { recursive: true });
  const launcher = path.join(runnerHome(), 'native-host.sh');
  const env = ['PATH', 'PINPROOF_RUNNER_HOME', 'PINPROOF_SEARCH_ROOT'].filter((k) => process.env[k]).map((k) => `export ${k}=${shell(process.env[k])}`);
  fs.writeFileSync(launcher, ['#!/bin/sh', ...env, `exec ${shell(process.execPath)} ${shell(HOST_BIN)} "$@"`, ''].join('\n'), { mode: 0o755 });
  const manifest = {
    name: NATIVE_HOST,
    description: `${BRAND} runner`,
    path: launcher,
    type: 'stdio',
    allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`),
  };
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${NATIVE_HOST}.json`), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  // 새로 설치한 코드로 돌도록, 떠 있던 러너는 끈다. 다음에 패널을 열면 다시 켜진다
  const pid = runnerPid();
  if (pid) process.kill(pid, 'SIGTERM');
  return { launcher, dirs, stopped: pid };
}

export function uninstallHost({ dirs = hostDirs() } = {}) {
  for (const dir of dirs) fs.rmSync(path.join(dir, `${NATIVE_HOST}.json`), { force: true });
  fs.rmSync(path.join(runnerHome(), 'native-host.sh'), { force: true });
  const pid = runnerPid();
  if (pid) process.kill(pid, 'SIGTERM');
  return { dirs, stopped: pid };
}
