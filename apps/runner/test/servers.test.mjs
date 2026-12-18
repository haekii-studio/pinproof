import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { findServers, matchServers, parseCwds, parseListening, parseWorktrees } from '../src/servers.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-servers-test-')));
const children = [];
after(() => {
  for (const c of children) c.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('git worktree list 를 읽는다. 첫 줄이 메인 워크트리', () => {
  const text = 'worktree /w/app\nHEAD aaa\nbranch refs/heads/main\n\nworktree /w/app/.claude/worktrees/card\nHEAD bbb\nbranch refs/heads/fix/card\n\nworktree /w/detached\nHEAD ccc\ndetached\n';
  assert.deepEqual(parseWorktrees(text), [
    { folder: '/w/app', branch: 'main', main: true },
    { folder: '/w/app/.claude/worktrees/card', branch: 'fix/card', main: false },
    { folder: '/w/detached', branch: null, main: false },
  ]);
});

test('lsof 의 듣는 포트와 작업 폴더를 읽는다', () => {
  const listening = parseListening('p10\nn*:5173\nn[::1]:5173\np20\nn127.0.0.1:5174\nn127.0.0.1:24678\n');
  assert.deepEqual([...listening], [[10, [5173]], [20, [5174, 24678]]]);
  assert.deepEqual([...parseCwds('p10\nfcwd\nn/w/app/apps/web\np20\nfcwd\nn/w/app/.claude/worktrees/card\n')], [
    [10, '/w/app/apps/web'],
    [20, '/w/app/.claude/worktrees/card'],
  ]);
});

test('서버는 가장 깊이 맞는 워크트리에 붙는다', () => {
  const worktrees = parseWorktrees('worktree /w/app\nbranch refs/heads/main\n\nworktree /w/app/.claude/worktrees/card\nbranch refs/heads/fix/card\n\nworktree /w/app2\nbranch refs/heads/x\n');
  const servers = matchServers(
    worktrees,
    new Map([[10, [5173]], [20, [5174]], [30, [8080]]]),
    new Map([[10, '/w/app/apps/web'], [20, '/w/app/.claude/worktrees/card/apps/web'], [30, '/elsewhere']]),
  );
  assert.deepEqual(servers.map((s) => [s.branch, s.servers]), [['main', [{ port: 5173, dir: 'apps/web' }]], ['fix/card', [{ port: 5174, dir: 'apps/web' }]], ['x', []]]);
});

test('실제 저장소와 워크트리에서 켜진 서버의 포트를 찾는다', { skip: !hasLsof() }, async () => {
  const repo = path.join(tmp, 'repo');
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
  fs.mkdirSync(repo);
  git('init', '-q', '-b', 'main');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  git('worktree', 'add', '-q', '-b', 'fix/card', path.join(repo, '.claude', 'worktrees', 'card'));
  const serve = async (cwd) => {
    const child = spawn(process.execPath, ['-e', "const s=require('http').createServer(()=>{}).listen(0,'127.0.0.1',()=>console.log(s.address().port))"], { cwd });
    children.push(child);
    return Number(await new Promise((r) => child.stdout.once('data', r)));
  };
  const mainPort = await serve(repo);
  const cardPort = await serve(path.join(repo, '.claude', 'worktrees', 'card'));
  const servers = findServers(repo);
  assert.deepEqual(servers.map((s) => [s.branch, s.main, s.servers]), [['main', true, [{ port: mainPort, dir: '' }]], ['fix/card', false, [{ port: cardPort, dir: '' }]]]);
});

test('git 저장소가 아니면 빈 목록', () => {
  assert.deepEqual(findServers(tmp), []);
});

function hasLsof() {
  try {
    execFileSync('lsof', ['-v'], { stdio: 'ignore' });
    return true;
  } catch (e) {
    return e.code !== 'ENOENT';
  }
}
