// 워크트리별로 켜져 있는 개발 서버의 포트를 찾는다. 검수 촬영이 고친 코드를 띄운 주소에서 찍게 하려고 쓴다.
// git worktree list 로 워크트리를, lsof 로 TCP 를 듣고 있는 프로세스와 그 작업 폴더를 읽어 맞춘다. 네트워크를 쓰지 않는다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });

/** `git worktree list --porcelain` → [{ folder, branch, main }]. 첫 워크트리가 메인 워크트리 */
export function parseWorktrees(text) {
  const list = [];
  for (const block of text.split(/\n\n+/)) {
    const folder = block.match(/^worktree (.+)$/m)?.[1];
    if (!folder) continue;
    const branch = block.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? null;
    list.push({ folder, branch, main: list.length === 0 });
  }
  return list;
}

/** `lsof -nP -iTCP -sTCP:LISTEN -Fpn` → Map(pid → 포트 목록) */
export function parseListening(text) {
  const ports = new Map();
  let pid = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid !== null) {
      const port = Number(line.match(/:(\d+)$/)?.[1]);
      if (!port) continue;
      const set = ports.get(pid) ?? new Set();
      set.add(port);
      ports.set(pid, set);
    }
  }
  return new Map([...ports].map(([p, set]) => [p, [...set].sort((a, b) => a - b)]));
}

/** `lsof -a -p <pid,...> -d cwd -Fpn` → Map(pid → 작업 폴더) */
export function parseCwds(text) {
  const cwds = new Map();
  let pid = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid !== null) cwds.set(pid, line.slice(1));
  }
  return cwds;
}

const inside = (dir, folder) => dir === folder || dir.startsWith(folder.endsWith(path.sep) ? folder : folder + path.sep);

/**
 * 프로세스 작업 폴더를 가장 깊이 맞는 워크트리에 붙인다. 워크트리가 메인 워크트리 안에 있어도 그 워크트리로 간다.
 * servers 의 dir 은 워크트리 안에서 서버를 켠 폴더(예: apps/web). 다른 워크트리에서 같은 앱의 서버를 고를 때 쓴다
 */
export function matchServers(worktrees, listening, cwds) {
  const result = worktrees.map((w) => ({ ...w, servers: [] }));
  for (const [pid, ports] of listening) {
    const cwd = cwds.get(pid);
    if (!cwd) continue;
    const owner = result.filter((w) => inside(cwd, w.folder)).sort((a, b) => b.folder.length - a.folder.length)[0];
    if (!owner) continue;
    const dir = path.relative(owner.folder, cwd).split(path.sep).join('/');
    for (const port of ports) if (!owner.servers.some((s) => s.port === port)) owner.servers.push({ port, dir });
  }
  for (const w of result) w.servers.sort((a, b) => a.port - b.port);
  return result;
}

/** 프로세스의 작업 폴더. lsof 가 못 읽으면(리눅스) /proc 을 본다 */
function readCwds(pids, exec) {
  if (!pids.length) return new Map();
  try {
    return parseCwds(exec('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fpn']));
  } catch {
    const cwds = new Map();
    for (const pid of pids) {
      try {
        cwds.set(pid, fs.readlinkSync(`/proc/${pid}/cwd`));
      } catch {}
    }
    return cwds;
  }
}

/** 이 저장소의 워크트리마다 켜져 있는 개발 서버 포트. git 이 아니면 빈 목록 */
export function findServers(root, { exec = run } = {}) {
  let worktrees;
  try {
    worktrees = parseWorktrees(exec('git', ['worktree', 'list', '--porcelain'], root));
  } catch {
    return [];
  }
  let listening = new Map();
  try {
    listening = parseListening(exec('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']));
  } catch {
    // lsof 가 없거나 듣는 프로세스가 없으면 exit 1
  }
  return matchServers(worktrees, listening, readCwds([...listening.keys()], exec));
}
