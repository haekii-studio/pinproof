#!/usr/bin/env node
// 문서 검사: 문서 안의 링크와 저장소 경로가 실제로 있는지, docs/ 의 문서가 같은 틀을 따르는지 본다.
// 문서 구조는 docs/README.md 에 있다. 사용: npm run check:docs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const tracked = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && fs.existsSync(path.join(ROOT, f)));
const files = new Set(tracked);
const dirs = new Set(tracked.flatMap((f) => f.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))));
const exists = (rel) => files.has(rel) || dirs.has(rel.replace(/\/$/, ''));

/** 백틱 안에서 저장소 경로로 보고 확인하는 앞부분 */
const REPO_PREFIXES = ['apps/', 'packages/', 'docs/', 'todo/', '.claude/', '.github/'];
/** 저장소 경로처럼 보이지만 확인하지 않는 것과 이유 */
const IGNORE = [
  ['.claude/commands/', '사용자 프로젝트나 개인 설정(~/.claude)의 경로'],
  ['.claude/skills/trace-screen-data', '사용자 프로젝트에 설치하던 옛 스킬'],
  ['/.output', '빌드 결과(저장소에 없음)'],
  ['/.output-e2e', '빌드 결과(저장소에 없음)'],
  ['test-results', '검증 증거(저장소에 없음)'],
  ['node_modules', '설치 결과'],
];
const ignored = (p) => IGNORE.some(([part]) => p.includes(part));

/** 문서 틀: docs/ 의 이 폴더들에 있는 문서(README 제외)는 맨 위 요약 표에 이 줄들을 둔다 */
const TEMPLATE = {
  architecture: ['관련 코드', '값의 정본', '검증'],
  decisions: ['이슈', '관련 코드', '값의 정본', '검증'],
  guides: ['관련 코드', '값의 정본', '검증'],
  features: ['관련 코드', '값의 정본', '검증'],
};

const problems = [];
const report = (file, line, message) => problems.push(`${file}:${line}: ${message}`);

/** GitHub 이 제목에서 만드는 앵커 */
export function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

const anchorCache = new Map();
function anchorsOf(rel) {
  if (anchorCache.has(rel)) return anchorCache.get(rel);
  const seen = new Map();
  const out = new Set();
  let fence = false;
  for (const line of fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!m) continue;
    const base = slug(m[1].replace(/`/g, ''));
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  anchorCache.set(rel, out);
  return out;
}

/** 코드 블록을 빼고, 줄마다 (줄 번호, 글, 백틱 조각들) */
function linesOf(rel) {
  const out = [];
  let fence = false;
  fs.readFileSync(path.join(ROOT, rel), 'utf8')
    .split('\n')
    .forEach((text, i) => {
      if (/^\s*(```|~~~)/.test(text)) {
        fence = !fence;
        return;
      }
      if (!fence) out.push({ n: i + 1, text });
    });
  return out;
}

function checkLink(rel, n, target) {
  if (/^(https?:|mailto:)/.test(target)) return;
  // 주소에 공백이 있으면 마크다운 링크가 아니다("[버튼](설명)" 같은 글)
  if (/\s/.test(target) || target === '') return;
  const [file, anchor] = target.split('#');
  const dest = file ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), decodeURI(file))) : rel;
  if (dest.startsWith('..')) return report(rel, n, `저장소 밖을 가리킵니다: ${target}`);
  if (!exists(dest)) return report(rel, n, `없는 파일: ${target}`);
  if (anchor && dest.endsWith('.md') && !anchorsOf(dest).has(decodeURI(anchor).toLowerCase())) {
    report(rel, n, `${dest} 에 없는 제목: #${anchor}`);
  }
}

function checkRepoPath(rel, n, raw) {
  const p = raw.replace(/[:#].*$/, '').replace(/[),.]+$/, '');
  if (!REPO_PREFIXES.some((x) => p.startsWith(x)) || /[\s<>*{}$]/.test(p) || ignored(p)) return;
  // 파일(확장자) · 폴더(끝의 /) · apps/ 와 packages/ 아래 이름만 경로로 본다. docs/unify-term-damgi 같은 브랜치 이름은 건너뛴다
  if (!/\.[a-z0-9]+$/i.test(p) && !p.endsWith('/') && !/^(apps|packages)\//.test(p)) return;
  if (!exists(p)) report(rel, n, `없는 경로: ${p}`);
}

// 1) 마크다운: 링크 · 앵커 · 백틱 경로. todo/ 는 작업 중 계획이라 그 안은 보지 않는다(다른 문서가 todo/ 를 가리키는 것은 본다)
for (const rel of tracked.filter((f) => f.endsWith('.md') && !f.includes('node_modules/') && !f.startsWith('todo/'))) {
  for (const { n, text } of linesOf(rel)) {
    const plain = text.replace(/`[^`]*`/g, '');
    for (const m of plain.matchAll(/\]\(([^)]*)\)/g)) checkLink(rel, n, m[1].replace(/\s+"[^"]*"$/, ''));
    for (const m of text.matchAll(/`([^`\n]+)`/g)) checkRepoPath(rel, n, m[1]);
  }
}

// 2) 스크립트 · 워크플로의 주석이 가리키는 문서
for (const rel of tracked.filter((f) => /^(\.claude|\.github)\/.*\.(mjs|js|yml|sh)$/.test(f))) {
  fs.readFileSync(path.join(ROOT, rel), 'utf8')
    .split('\n')
    .forEach((text, i) => {
      for (const m of text.matchAll(/((?:docs|todo|\.claude|\.github|apps|packages)\/[\w./-]*\.md)\b/g)) checkRepoPath(rel, i + 1, m[1]);
    });
}

// 3) docs/ 의 문서 틀
for (const rel of tracked.filter((f) => /^docs\/[^/]+\/[^/]+\.md$/.test(f) && !f.endsWith('/README.md'))) {
  const need = TEMPLATE[rel.split('/')[1]];
  if (!need) {
    report(rel, 1, `docs/ 의 정해진 폴더(${Object.keys(TEMPLATE).join(' · ')})에 있지 않습니다`);
    continue;
  }
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const row of need) if (!new RegExp(`^\\|\\s*${row}\\s*\\|`, 'm').test(text)) report(rel, 1, `맨 위 요약 표에 "${row}" 줄이 없습니다(docs/README.md "문서 틀")`);
}

// 4) 목차가 docs/ 의 모든 문서를 가리키는지
const index = fs.readFileSync(path.join(ROOT, 'docs/README.md'), 'utf8');
for (const rel of tracked.filter((f) => /^docs\/.+\.md$/.test(f) && f !== 'docs/README.md')) {
  if (!index.includes(`(${rel.slice('docs/'.length)}`)) report('docs/README.md', 1, `목차에 없는 문서: ${rel}`);
}

if (problems.length) {
  console.error(`문서 검사 실패 (${problems.length}건)\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`문서 검사 통과 (마크다운 ${tracked.filter((f) => f.endsWith('.md')).length}개)`);
