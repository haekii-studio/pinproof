#!/usr/bin/env node
// 제품 이름을 한 번에 바꾼다. 사용: npm run rename:brand -- <새 이름> [--dry-run]
// 정본 packages/shared/src/brand.mjs 의 BRAND 와, 저장소의 문서 · 주석 · 테스트에 적힌 같은 이름을 함께 바꾼다.
// 코드의 화면 문구는 BRAND · ARCHIVE_NAME 상수를 쓰므로 정본만 바뀌면 따라 바뀐다.
// 이름 앞뒤에 영문 · 숫자 · _ 가 붙은 식별자(usePinProof 같은 코드 이름)와 소문자 pinproof(.pinproof/ · @pinproof/* · /pinproof)는 건드리지 않는다.
// 절차와 따로 할 일은 docs/guides/rename-brand.md 에 있다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BRAND_FILE = 'packages/shared/src/brand.mjs';
const TEMPLATES_FILE = 'apps/extension/lib/templates.ts';
/** 글자가 아닌 파일과 생성 파일은 건드리지 않는다 */
const SKIP = [/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|zip|pdf)$/i, /(^|\/)package-lock\.json$/];

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const next = args.filter((a) => a !== '--dry-run').join(' ').trim();

const { BRAND: current } = await import(pathToFileURL(path.join(ROOT, BRAND_FILE)).href);

function stop(message) {
  console.error(`중단: ${message}`);
  process.exit(1);
}
if (!next) stop('새 이름을 주세요. 예: npm run rename:brand -- PINProof');
if (/['"`$\\\n<>{}]/.test(next)) stop('이름에 따옴표 · 백틱 · $ · \\ · <> · {} · 줄바꿈은 쓸 수 없습니다.');
if (next === current) stop(`이미 ${current} 입니다.`);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = new RegExp(`(?<![A-Za-z0-9_])${escape(current)}(?![A-Za-z0-9_])`, 'g');

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && !SKIP.some((re) => re.test(f)) && fs.existsSync(path.join(ROOT, f)));

let total = 0;
const changed = [];
for (const file of files) {
  const full = path.join(ROOT, file);
  const text = fs.readFileSync(full, 'utf8');
  if (text.includes('\0')) continue;
  const count = text.match(pattern)?.length ?? 0;
  if (!count) continue;
  total += count;
  changed.push(file);
  console.log(`${String(count).padStart(4)}  ${file}`);
  if (!dryRun) fs.writeFileSync(full, text.replace(pattern, next));
}

if (!changed.includes(BRAND_FILE)) stop(`${BRAND_FILE} 에서 지금 이름 ${current} 을 찾지 못했습니다. 정본을 직접 고친 적이 있는지 확인하세요.`);

// WORKFLOW.md 문구가 바뀌므로 연결한 프로젝트가 갱신 안내를 받게 버전을 올린다
const templates = path.join(ROOT, TEMPLATES_FILE);
const tpl = fs.readFileSync(templates, 'utf8');
const m = tpl.match(/export const WORKFLOW_VERSION = (\d+);/);
if (!m) stop(`${TEMPLATES_FILE} 에서 WORKFLOW_VERSION 을 찾지 못했습니다.`);
const workflow = Number(m[1]) + 1;
if (!dryRun) fs.writeFileSync(templates, tpl.replace(m[0], `export const WORKFLOW_VERSION = ${workflow};`));

console.log(`\n${current} → ${next}: 파일 ${changed.length}개 · ${total}곳${dryRun ? ' (--dry-run: 바꾸지 않음)' : ''}`);
console.log(`WORKFLOW_VERSION ${m[1]} → ${workflow}`);
console.log('\n따로 할 일(docs/guides/rename-brand.md):');
console.log('  - 그림 다시 그리기: docs/architecture/images/*.html 을 바꿨으면 node .github/scripts/render-diagram.mjs <그림.html>');
console.log('  - 이름이 그려진 이미지(README 데모 GIF 등)는 다시 찍어야 함');
console.log('  - 확인: npm run compile && npm test && npm run check:docs && npm run build:web && npm run build:ext');
