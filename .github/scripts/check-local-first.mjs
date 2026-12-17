#!/usr/bin/env node
// 로컬 퍼스트 검사: 확장프로그램 · 웹 · 공용 패키지의 코드에 외부로 데이터를 보낼 수 있는 호출이 새로 들어왔는지 본다.
// 3단계(패턴 수집) 전까지 PinProof 는 외부로 데이터를 보내지 않는다(AGENTS.md "로드맵").
// 네트워크를 써야 하는 코드는 아래 ALLOW 에 파일 · 패턴 · 이유를 적어야 통과한다.
// 실행: node .github/scripts/check-local-first.mjs

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const SCAN_DIRS = ['apps/extension', 'apps/web', 'apps/runner', 'packages/shared'];
const SKIP_DIRS = new Set(['node_modules', '.output', '.output-e2e', '.wxt', 'dist', 'tests', 'test-results', 'e2e']);
const EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs|html)$/;
const SKIP_FILES = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** 외부로 데이터를 보낼 수 있는 호출 */
const PATTERNS = [
  { name: 'fetch', re: /\bfetch\s*\(/ },
  { name: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/ },
  { name: 'sendBeacon', re: /\bsendBeacon\b/ },
  { name: 'WebSocket', re: /\bnew\s+WebSocket\b/ },
  { name: 'EventSource', re: /\bnew\s+EventSource\b/ },
  { name: 'remote import', re: /\bimport\s*\(\s*['"`]https?:/ },
];

/** 허용 목록: 외부로 보내지 않는다는 것을 확인한 자리. 새로 넣을 때 이유를 한 줄로 적는다 */
const ALLOW = [
  {
    file: 'apps/extension/lib/pending-requests.ts',
    pattern: 'XMLHttpRequest',
    reason: '페이지의 XHR 를 감싸 진행 중인 요청 수만 센다. 직접 보내는 요청은 없다',
  },
  {
    file: 'apps/extension/entrypoints/sidepanel/useReviewRun.ts',
    pattern: 'fetch',
    reason: '검수 때 찍은 화면(data URL)을 Blob 으로 바꾼다. 네트워크를 쓰지 않는다',
  },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (EXTENSIONS.test(name) && !SKIP_FILES.test(name)) yield path;
  }
}

const found = [];
for (const dir of SCAN_DIRS) {
  for (const path of walk(join(ROOT, dir))) {
    const file = relative(ROOT, path).split(sep).join('/');
    readFileSync(path, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        for (const p of PATTERNS) if (p.re.test(line)) found.push({ file, line: i + 1, pattern: p.name, text: line.trim() });
      });
  }
}

const allowed = (f) => ALLOW.some((a) => a.file === f.file && a.pattern === f.pattern);
const blocked = found.filter((f) => !allowed(f));
const unused = ALLOW.filter((a) => !found.some((f) => f.file === a.file && f.pattern === a.pattern));

if (blocked.length) {
  console.error('로컬 퍼스트 검사 실패: 외부로 데이터를 보낼 수 있는 호출이 허용 목록에 없습니다.\n');
  for (const f of blocked) console.error(`  ${f.file}:${f.line}  [${f.pattern}]  ${f.text}`);
  console.error(
    '\n3단계(패턴 수집) 전까지 PinProof 는 외부로 데이터를 보내지 않습니다(AGENTS.md "로드맵").' +
      '\n외부로 보내지 않는 호출이면 .github/scripts/check-local-first.mjs 의 ALLOW 에 파일 · 패턴 · 이유를 적어 주세요.',
  );
  process.exit(1);
}
if (unused.length) {
  console.error('로컬 퍼스트 검사 실패: 허용 목록에 더 이상 쓰이지 않는 항목이 있습니다. 지워 주세요.\n');
  for (const a of unused) console.error(`  ${a.file}  [${a.pattern}]`);
  process.exit(1);
}
console.log(`로컬 퍼스트 검사 통과 (허용된 호출 ${found.length}곳)`);
