// PINProof 러너: 연결한 프로젝트의 .pinproof/requests/ 를 보고, 패널이 보낸 요청을 설정에서 고른 에이전트로 처리한다.
// 네트워크를 쓰지 않는다. 요청 · 상태는 모두 프로젝트의 .pinproof/ 파일로 주고받는다.
import { BRAND } from '../../../packages/shared/src/brand.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// 진행 로그 해석은 패널과 함께 쓴다(의존성 없는 JS)
import { agentMessage } from '../../../packages/shared/src/agentLog.mjs';
import {
  HEARTBEAT_MS,
  LOGS_DIR,
  REQUESTS_DIR,
  RUNNER_DIR,
  RUNNER_PROTOCOL,
  SESSION_FILE,
  STATUS_FILE,
} from './protocol.mjs';

export const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const NOTES_DIR = '.pinproof';
const ITEM_FILE = /^\d{3,}\.md$/;

// ---------- 설정 ----------

/** 설정 · 로그를 두는 폴더. 테스트는 PINPROOF_RUNNER_HOME 으로 바꾼다 */
export const runnerHome = () => process.env.PINPROOF_RUNNER_HOME || path.join(os.homedir(), '.pinproof');
export const configPath = () => path.join(runnerHome(), 'runner.json');

/**
 * 에이전트 실행 방법. {prompt} · {sessionId} 는 실행할 때 바꿔 넣는다.
 * resume 이 있으면 같은 프로젝트의 다음 요청은 앞 세션을 이어서 실행한다.
 * open 은 사용자가 터미널에서 그 세션을 대화형으로 이어 여는 명령이다(watch · 패널의 이어 열기).
 * desktop 은 그 세션을 Claude 앱(Desktop)에서 이어 여는 명령, interactive 는 보내는 곳이 "터미널" 일 때 새 대화형 세션을 여는 명령이다.
 * 헤드리스 실행은 도중에 승인을 물을 수 없어서, 읽기와 프로젝트 안 파일 수정만 미리 허용한다(acceptEdits).
 * 그 밖의 명령은 거절되고(--permission-prompts none: 승인할 사람이 없다고 알려 되풀이하지 않게 함),
 * 되돌릴 수 없거나 밖으로 나가는 명령은 CLAUDE_DENY 로 늘 막는다. 검증 명령은 프로젝트 설정에서 허용한다.
 * stream-json 은 한 줄에 이벤트 하나를 바로바로 내서, 처리 중에도 로그로 진행을 볼 수 있다(agentLog.mjs 가 읽음).
 */
const CLAUDE_STREAM = ['--output-format', 'stream-json', '--verbose'];

/**
 * 헤드리스 실행에서 따로 허용하는 것.
 * - 읽기 전용 git 명령: 처리 절차의 `수정 위치`(브랜치 · 커밋 · 작업 폴더)와 `변경 규모` 를 채우는 데 쓴다.
 * `git -C <폴더>` 꼴은 Claude Code 가 읽기 전용으로 보지 않아 승인을 물으므로 함께 둔다.
 * - 고친 내용 남기기: 사용자가 `pinproof` 라는 이름으로 연결한 자기 서버의 MCP 도구 하나. 연결하지 않았으면 도구가 없어 아무 일도 하지 않는다.
 */
const GIT_READ = [
  'Bash(git branch --show-current)',
  'Bash(git -C * branch --show-current)',
  'Bash(git rev-parse *)',
  'Bash(git -C * rev-parse *)',
  'Bash(git worktree list)',
  'Bash(git worktree list *)',
  'Bash(git -C * worktree list)',
  'Bash(git -C * worktree list *)',
  'Bash(git -C * status)',
  'Bash(git -C * status *)',
  'Bash(git -C * log *)',
  'Bash(git -C * diff *)',
];
export const CLAUDE_ALLOW = [...GIT_READ, 'mcp__pinproof__record_fix'];

/**
 * 헤드리스 실행에서 늘 막는 것. 금지는 어느 설정 파일의 허용보다 앞서서, 프로젝트 설정으로 다시 열 수 없다.
 * 이름 규칙에 맞춰 막는 것이라 `sh -c` 같은 우회까지 막지는 못한다. 실수를 막는 바닥이다.
 */
export const CLAUDE_DENY = [
  // 네트워크: 항목의 메모 · 주소 · 스크린샷이 밖으로 나가지 않게
  'WebFetch',
  'WebSearch',
  'Bash(curl *)',
  'Bash(wget *)',
  // 바깥 반영: 되돌릴 수 없다
  'Bash(git push)',
  'Bash(git push *)',
  'Bash(git -C * push)',
  'Bash(git -C * push *)',
  'Bash(gh *)',
  'Bash(npm publish *)',
  'Bash(pnpm publish *)',
  'Bash(yarn publish *)',
  // 의존성 설치: 네트워크를 쓰고 lockfile 이 바뀐다
  'Bash(npm install)',
  'Bash(npm install *)',
  'Bash(npm i *)',
  'Bash(npm ci)',
  'Bash(npm add *)',
  'Bash(pnpm install)',
  'Bash(pnpm install *)',
  'Bash(pnpm add *)',
  'Bash(yarn)',
  'Bash(yarn install)',
  'Bash(yarn add *)',
  'Bash(pip install *)',
  'Bash(pip3 install *)',
  'Bash(brew install *)',
  // 프로젝트 밖
  'Bash(sudo *)',
  // 항목 파일은 지우거나 옮기지 않는다(처리 절차)
  'Bash(rm *.pinproof*)',
  'Bash(rmdir *.pinproof*)',
  'Bash(mv *.pinproof*)',
];
const headless = (/** @type {string[]} */ allow) => ['--allowedTools', ...allow, '--disallowedTools', ...CLAUDE_DENY, '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', ...CLAUDE_STREAM];
const CLAUDE_HEADLESS = headless(CLAUDE_ALLOW);
export const DEFAULT_AGENTS = {
  claude: {
    start: ['claude', '-p', '{prompt}', '--session-id', '{sessionId}', ...CLAUDE_HEADLESS],
    resume: ['claude', '-p', '{prompt}', '--resume', '{sessionId}', ...CLAUDE_HEADLESS],
    open: ['claude', '--resume', '{sessionId}'],
    desktop: ['claude', '--desktop', '--resume', '{sessionId}'],
    interactive: ['claude', '{prompt}'],
  },
};

/** 예전 기본 명령들. 설정에 이대로 저장돼 있으면 지금 기본값으로 바꾼다(사용자가 고친 명령은 그대로 둔다) */
const LEGACY_CLAUDE = [
  {
    start: ['claude', '-p', '{prompt}', '--session-id', '{sessionId}', '--permission-mode', 'acceptEdits'],
    resume: ['claude', '-p', '{prompt}', '--resume', '{sessionId}', '--permission-mode', 'acceptEdits'],
  },
  {
    start: ['claude', '-p', '{prompt}', '--session-id', '{sessionId}', '--permission-mode', 'acceptEdits', ...CLAUDE_STREAM],
    resume: ['claude', '-p', '{prompt}', '--resume', '{sessionId}', '--permission-mode', 'acceptEdits', ...CLAUDE_STREAM],
  },
  // record_fix 를 허용하기 전
  {
    start: ['claude', '-p', '{prompt}', '--session-id', '{sessionId}', ...headless(GIT_READ)],
    resume: ['claude', '-p', '{prompt}', '--resume', '{sessionId}', ...headless(GIT_READ)],
  },
];
const sameArgs = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);

/** 요청에 남기는 에이전트 마지막 출력의 최대 길이(글자) */
export const MESSAGE_LIMIT = 4000;

export function defaultConfig() {
  return { agent: 'claude', agents: structuredClone(DEFAULT_AGENTS), projects: [] };
}

export function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    const base = defaultConfig();
    // 기본 에이전트는 저장된 값 위에 새로 생긴 명령(예: open)만 더한다
    const agents = { ...base.agents };
    for (const [name, agent] of Object.entries(saved.agents ?? {})) {
      const merged = { ...(base.agents[name] ?? {}), ...agent };
      if (name === 'claude') for (const key of ['start', 'resume']) if (LEGACY_CLAUDE.some((old) => sameArgs(merged[key], old[key]))) merged[key] = base.agents.claude[key];
      agents[name] = merged;
    }
    return {
      agent: typeof saved.agent === 'string' ? saved.agent : base.agent,
      agents,
      projects: Array.isArray(saved.projects) ? saved.projects.filter((p) => typeof p === 'string') : [],
    };
  } catch {
    return defaultConfig();
  }
}

export function saveConfig(config) {
  writeJson(configPath(), config);
}

/** 프로젝트 폴더를 연결한다. PINProof 확장프로그램으로 먼저 연결해 .pinproof/ 가 있어야 한다 */
export function linkProject(dir) {
  const root = path.resolve(dir);
  if (!fs.existsSync(path.join(root, NOTES_DIR))) {
    throw new Error(`${root} 에 .pinproof/ 가 없습니다. ${BRAND} 패널에서 이 폴더를 먼저 연결하세요.`);
  }
  const config = loadConfig();
  if (!config.projects.includes(root)) config.projects.push(root);
  saveConfig(config);
  return root;
}

export function unlinkProject(dir) {
  const root = path.resolve(dir);
  const config = loadConfig();
  config.projects = config.projects.filter((p) => p !== root);
  saveConfig(config);
  return root;
}

// ---------- 파일 ----------

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // 패널이 쓰는 중인 파일을 읽지 않도록 임시 파일에 쓴 뒤 바꾼다
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

const notes = (root, ...rest) => path.join(root, NOTES_DIR, ...rest);

/** 아직 맡지 않은 요청을 만든 순서대로 */
export function queuedRequests(root) {
  const dir = notes(root, REQUESTS_DIR);
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  } catch {
    return [];
  }
  return names
    .map((name) => ({ file: path.join(dir, name), request: readJson(path.join(dir, name)) }))
    .filter(({ request }) => request && request.state === 'queued')
    .sort((a, b) => String(a.request.createdAt).localeCompare(String(b.request.createdAt)));
}

// ---------- 프롬프트 ----------

/**
 * 요청의 항목 목록으로 프롬프트를 만든다. 요청 파일에 적힌 글을 그대로 넘기지 않는다:
 * .pinproof/ 에 누가 요청 파일을 넣어도 에이전트가 받는 지시는 "WORKFLOW 대로 이 항목들을 처리" 로만 한정된다.
 * 문구는 packages/shared 의 itemsPrompt 와 같다(확장프로그램 테스트가 확인한다).
 */
export function promptFor(items, category) {
  const head = category
    ? `\`.pinproof/WORKFLOW.md\` 절차대로 "${category}" 카테고리의 아래 항목 ${items.length}건을 처리해줘(목록에 없는 항목은 건드리지 마).`
    : `\`.pinproof/WORKFLOW.md\` 절차대로 아래 항목을 처리해줘.`;
  return (
    `${head}\n` +
    items.map((n) => `- \`.pinproof/items/${n}\``).join('\n') +
    `\n처리를 끝낸 항목은 그 파일의 \`status\`를 \`완료\`로 바꾸고 \`## 처리 기록\`을 남겨줘.\n` +
    `지금 폴더에 \`.pinproof/\`가 없으면 \`git worktree list\` 첫 줄(메인 워크트리)의 \`.pinproof/\`에서 찾아 읽고, 코드 수정은 지금 폴더에서 해줘.`
  );
}

/** 요청이 처리할 수 있는 모양인지. 문제가 있으면 이유를 돌려준다 */
export function checkRequest(root, request) {
  if (request.protocol !== RUNNER_PROTOCOL) return `요청 형식 버전이 다릅니다(요청 ${request.protocol}, 러너 ${RUNNER_PROTOCOL}). 확장프로그램과 러너를 같은 버전으로 맞추세요.`;
  if (!Array.isArray(request.items) || request.items.length === 0) return '처리할 항목이 없습니다.';
  const bad = request.items.find((n) => typeof n !== 'string' || !ITEM_FILE.test(n));
  if (bad !== undefined) return `항목 파일 이름이 올바르지 않습니다: ${bad}`;
  const missing = request.items.find((n) => !fs.existsSync(notes(root, 'items', n)));
  if (missing) return `항목 파일이 없습니다: .pinproof/items/${missing}`;
  if (request.category !== undefined && (typeof request.category !== 'string' || /[\r\n]/.test(request.category))) return '카테고리 이름이 올바르지 않습니다.';
  return null;
}

// ---------- 결과 확인 ----------

/** 항목 md 의 frontmatter status(없으면 빈 글자). 파일이 없으면 null. 완료 판단은 패널(itemStatus)과 같다 */
export function itemStatus(root, name) {
  let text;
  try {
    text = fs.readFileSync(notes(root, 'items', name), 'utf8');
  } catch {
    return null;
  }
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  return /^status:\s*(.*?)\s*$/m.exec(head)?.[1] ?? '';
}

/**
 * 에이전트가 끝난 뒤 보낸 항목 가운데 완료로 바뀐 것과 아닌 것.
 * 파일이 사라진 항목(사용자가 지움)은 어느 쪽에도 넣지 않는다.
 */
export function itemOutcome(root, items) {
  const completed = [];
  const incomplete = [];
  for (const name of items) {
    const status = itemStatus(root, name);
    if (status === '완료') completed.push(name);
    else if (status !== null) incomplete.push(name);
  }
  return { completed, incomplete };
}

/** 에이전트의 마지막 말(stream-json 의 result, 아니면 로그 끝부분). 멈춘 이유가 대개 여기에 있다 */
export function logMessage(file, limit = MESSAGE_LIMIT) {
  try {
    return agentMessage(fs.readFileSync(file, 'utf8'), limit);
  } catch {
    return '';
  }
}

const shellQuote = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`);

/** 사용자가 터미널에서 이 세션을 이어 여는 명령. 에이전트에 open 이 없으면 undefined */
export function openCommand(agent, root, sessionId) {
  if (!Array.isArray(agent.open) || agent.open.length === 0) return undefined;
  const args = agent.open.map((a) => a.replaceAll('{sessionId}', sessionId));
  return `cd ${shellQuote(root)} && ${args.map(shellQuote).join(' ')}`;
}

// ---------- 실행 ----------

export function commandFor(agent, { resume, prompt, sessionId }) {
  const template = resume && agent.resume ? agent.resume : agent.start;
  if (!Array.isArray(template) || template.length === 0) throw new Error('에이전트 실행 명령(start)이 없습니다.');
  const args = template.map((a) => a.replaceAll('{prompt}', prompt).replaceAll('{sessionId}', sessionId));
  return { cmd: args[0], args: withoutUnsupported(args[0], args.slice(1)) };
}

/** --permission-prompts 를 아는 가장 낮은 Claude Code 버전 */
export const PERMISSION_PROMPTS_SINCE = [2, 1, 259];
const versions = new Map();

/** 실행 파일의 버전(`--version` 의 첫 x.y.z). 모르면 null. 실행 파일마다 한 번만 묻는다 */
export function cliVersion(cmd) {
  if (!versions.has(cmd)) {
    const out = spawnSync(cmd, ['--version'], { encoding: 'utf8', timeout: 10_000 });
    const m = String(out.stdout ?? '').match(/(\d+)\.(\d+)\.(\d+)/);
    versions.set(cmd, m ? m.slice(1, 4).map(Number) : null);
  }
  return versions.get(cmd);
}

const atLeast = (v, min) => {
  for (let i = 0; i < min.length; i++) if (v[i] !== min[i]) return v[i] > min[i];
  return true;
};

/** 설치된 Claude Code 가 모르는 옵션은 뺀다. 모르는 옵션이 있으면 실행이 바로 실패한다 */
export function withoutUnsupported(cmd, args, version = () => cliVersion(cmd)) {
  const at = args.indexOf('--permission-prompts');
  if (at === -1) return args;
  const v = version();
  if (v && atLeast(v, PERMISSION_PROMPTS_SINCE)) return args;
  return [...args.slice(0, at), ...args.slice(at + 2)];
}

/**
 * 연결한 프로젝트들을 돌며 요청을 처리한다. 프로젝트마다 한 번에 하나씩, 만든 순서대로.
 * log(문장) 로 진행을 알린다. tick() 을 주기적으로 부르면 된다(start() 가 그렇게 한다).
 */
export function createRunner({ log = () => {}, now = () => new Date() } = {}) {
  const busy = new Map(); // 프로젝트 → 처리 중인 요청 id
  const lastBeat = new Map();
  const recovered = new Set();

  function beat(root, force = false) {
    const t = now().getTime();
    if (!force && t - (lastBeat.get(root) ?? 0) < HEARTBEAT_MS) return;
    lastBeat.set(root, t);
    const config = loadConfig();
    writeJson(notes(root, RUNNER_DIR, STATUS_FILE), {
      protocol: RUNNER_PROTOCOL,
      version: VERSION,
      agent: config.agent,
      pid: process.pid,
      updatedAt: now().toISOString(),
      busy: busy.get(root) ?? null,
    });
  }

  /** 앞선 러너가 처리하다 꺼진 요청은 실패로 돌린다(같은 요청을 몰래 다시 돌리지 않는다) */
  function recover(root) {
    if (recovered.has(root)) return;
    recovered.add(root);
    const dir = notes(root, REQUESTS_DIR);
    let names = [];
    try {
      names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
    } catch {
      return;
    }
    for (const name of names) {
      const file = path.join(dir, name);
      const request = readJson(file);
      if (request?.state === 'running' && request.runnerPid !== process.pid) {
        writeJson(file, { ...request, state: 'failed', finishedAt: now().toISOString(), error: '러너가 처리 도중 꺼졌습니다. 다시 보내 주세요.' });
      }
    }
  }

  function run(root, file, request) {
    const config = loadConfig();
    const agentName = config.agent;
    const agent = config.agents[agentName];
    const fail = (error) => writeJson(file, { ...request, state: 'failed', finishedAt: now().toISOString(), error });
    if (!agent) return fail(`설정에 "${agentName}" 에이전트의 실행 방법이 없습니다.`);
    const problem = checkRequest(root, request);
    if (problem) return fail(problem);

    // 차례를 기다리는 동안 패널에서 멈췄으면 시작하지 않는다
    if (readJson(file)?.state !== 'queued') return;

    const sessionFile = notes(root, RUNNER_DIR, SESSION_FILE);
    const saved = readJson(sessionFile);
    const resume = Boolean(agent.resume) && !request.newSession && saved?.agent === agentName && typeof saved.sessionId === 'string';
    const sessionId = resume ? saved.sessionId : randomUUID();
    let command;
    try {
      command = commandFor(agent, { resume, prompt: promptFor(request.items, request.category), sessionId });
    } catch (e) {
      return fail(e.message);
    }

    const logFile = notes(root, RUNNER_DIR, LOGS_DIR, `${request.id}.log`);
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const out = fs.openSync(logFile, 'a');
    const running = {
      ...request,
      state: 'running',
      runnerPid: process.pid,
      agent: agentName,
      sessionId,
      resumed: resume,
      startedAt: now().toISOString(),
      log: path.relative(notes(root), logFile),
    };
    writeJson(file, running);
    busy.set(root, request.id);
    beat(root, true);
    log(`${path.basename(root)} · ${request.id}: ${agentName} 실행 (${request.items.join(', ')})${resume ? ' · 이어서' : ''}`);

    return new Promise((resolve) => {
      let settled = false;
      const finish = (patch) => {
        if (settled) return;
        settled = true;
        fs.closeSync(out);
        // 프로세스가 정상으로 끝나도 항목이 완료됐다는 뜻은 아니다(권한 거부 · 질문으로 멈출 수 있다). 항목 파일로 확인한다
        const outcome = itemOutcome(root, request.items);
        // 사용자가 watch 에서 멈추고 터미널로 넘겼거나(handoffAt) 패널에서 멈췄으면(stoppedAt), 끊긴 것은 실패가 아니라 미완료다
        const marks = readJson(file) ?? {};
        const { handoffAt, stoppedAt } = marks;
        const handedOff = Boolean(handoffAt);
        const stopped = !handedOff && Boolean(stoppedAt);
        if (handedOff || stopped) patch = { state: outcome.incomplete.length ? 'incomplete' : 'done', exitCode: patch.exitCode ?? null, ...(handedOff ? { handedOff: true } : { stopped: true }) };
        else if (patch.state === 'done' && outcome.incomplete.length) patch = { ...patch, state: 'incomplete' };
        const message = logMessage(logFile);
        const resumeCommand = openCommand(agent, root, sessionId);
        writeJson(file, { ...running, ...(handedOff ? { handoffAt } : {}), ...(stopped ? { stoppedAt } : {}), ...patch, ...outcome, ...(message ? { message } : {}), ...(resumeCommand ? { resumeCommand } : {}), finishedAt: now().toISOString() });
        // 미완료는 에이전트가 정상으로 끝난 것이라, 다음 요청도 같은 세션을 이어 간다(앞 대화의 조사 결과를 쓴다)
        if (patch.state !== 'failed') {
          writeJson(sessionFile, { agent: agentName, sessionId, updatedAt: now().toISOString() });
        } else if (resume) {
          // 이어 갈 세션이 사라졌을 수 있다. 다음 요청은 새 세션으로 시작한다
          fs.rmSync(sessionFile, { force: true });
        }
        busy.delete(root);
        beat(root, true);
        const summary = (handedOff ? '터미널로 넘김 · ' : stopped ? '패널에서 멈춤 · ' : '') + ({ done: '완료', incomplete: `미완료 ${outcome.incomplete.join(', ')}` }[patch.state] ?? `실패 (${patch.error})`);
        log(`${path.basename(root)} · ${request.id}: ${summary}`);
        resolve();
      };
      let child;
      try {
        child = spawn(command.cmd, command.args, { cwd: root, stdio: ['ignore', out, out], env: process.env });
      } catch (e) {
        finish({ state: 'failed', error: `에이전트를 실행하지 못했습니다: ${e.message}` });
        return;
      }
      // watch 가 멈출 수 있게 에이전트 pid 를 남긴다
      writeJson(file, { ...running, agentPid: child.pid });
      child.on('error', (e) => finish({ state: 'failed', error: `에이전트를 실행하지 못했습니다: ${e.message}` }));
      child.on('close', (code, signal) =>
        finish(code === 0 ? { state: 'done', exitCode: 0 } : { state: 'failed', exitCode: code, error: signal ? `에이전트가 ${signal} 로 멈췄습니다.` : `에이전트가 코드 ${code} 로 끝났습니다. 로그를 확인하세요.` }),
      );
    });
  }

  /** 한 바퀴: 상태 파일을 고치고, 쉬고 있는 프로젝트에 요청이 있으면 실행을 시작한다(끝날 때까지 기다리지 않는다) */
  function tick() {
    const started = [];
    for (const root of loadConfig().projects) {
      if (!fs.existsSync(notes(root))) continue;
      recover(root);
      beat(root);
      if (busy.has(root)) continue;
      const [next] = queuedRequests(root);
      if (next) started.push(run(root, next.file, next.request));
    }
    return Promise.all(started);
  }

  /** 러너를 끌 때 연결 표시를 바로 지운다 */
  function stop() {
    for (const root of loadConfig().projects) fs.rmSync(notes(root, RUNNER_DIR, STATUS_FILE), { force: true });
  }

  return { tick, stop, busy };
}

/** 한 컴퓨터에서 러너는 하나만 돈다 */
export function acquireLock() {
  const file = path.join(runnerHome(), 'runner.lock');
  const other = Number(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : NaN);
  if (Number.isInteger(other) && other !== process.pid) {
    try {
      process.kill(other, 0);
      throw new Error(`러너가 이미 실행 중입니다(pid ${other}).`);
    } catch (e) {
      if (e.code !== 'ESRCH') throw e;
    }
  }
  fs.mkdirSync(runnerHome(), { recursive: true });
  fs.writeFileSync(file, String(process.pid));
  return () => fs.rmSync(file, { force: true });
}
