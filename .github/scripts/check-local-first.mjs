#!/usr/bin/env node
// 로컬 퍼스트 검사: 확장프로그램 · 웹 · 공용 패키지의 코드에 외부로 데이터를 보낼 수 있는 호출이 새로 들어왔는지 본다.
// PINProof 는 수집 결정(docs/decisions/collection.md)이 정한 수집 말고는 외부로 데이터를 보내지 않는다(AGENTS.md "로드맵").
// 네트워크를 써야 하는 코드는 아래 ALLOW 에 파일 · 패턴 · 이유를 적어야 통과한다.
// 실행: node .github/scripts/check-local-first.mjs

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const SCAN_DIRS = ['apps/extension', 'apps/web', 'apps/runner', 'apps/server', 'packages/shared'];
const SKIP_DIRS = new Set(['node_modules', '.output', '.output-e2e', '.wxt', 'dist', 'tests', 'test-results', 'e2e']);
const EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs|html)$/;
const SKIP_FILES = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** 외부로 데이터를 보낼 수 있는 호출 */
const PATTERNS = [
  // 호출뿐 아니라 값으로 넘기는 것(doFetch = fetch)도 잡는다
  { name: 'fetch', re: /\bfetch\b(?!-)/ },
  { name: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/ },
  { name: 'sendBeacon', re: /\bsendBeacon\b/ },
  { name: 'WebSocket', re: /\bnew\s+WebSocket\b/ },
  { name: 'EventSource', re: /\bnew\s+EventSource\b/ },
  { name: 'remote import', re: /\bimport\s*\(\s*['"`]https?:/ },
];

/** 허용 목록: 외부로 보내지 않는다는 것을 확인한 자리. 새로 넣을 때 이유를 한 줄로 적는다 */
const ALLOW = [
  {
    file: 'apps/extension/lib/build.ts',
    pattern: 'fetch',
    reason: '확장프로그램 자기 폴더의 build.json 만 읽어 새 빌드가 있는지 본다(chrome-extension 주소, GET). 네트워크로 나가지 않는다',
  },
  {
    file: 'apps/extension/lib/sourcemap.ts',
    pattern: 'fetch',
    reason: '담는 페이지가 이미 불러온 모듈 파일과 그 소스맵을 같은 주소에서 다시 읽기만 한다(GET). 사용자의 데이터를 보내지 않는다',
  },
  {
    file: 'apps/extension/lib/collect.ts',
    pattern: 'fetch',
    reason: '넘긴 항목의 원문을 사용자가 주소와 토큰을 넣어 연결한 자기 PINProof 서버로만 보낸다. 기본은 미연결(docs/decisions/collection.md)',
  },
  {
    file: 'apps/web/src/entities/handoff/api/pinproof-server.ts',
    pattern: 'fetch',
    reason: 'PINProof Archive 가 사용자가 주소와 토큰을 넣어 연결한 자기 PINProof 서버에서 쌓인 넘김을 읽기만 한다(GET). 기본은 미연결(docs/decisions/collection.md)',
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
    '\nPINProof 는 수집 결정(docs/decisions/collection.md)이 정한 수집 말고는 외부로 데이터를 보내지 않습니다(AGENTS.md "로드맵").' +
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
