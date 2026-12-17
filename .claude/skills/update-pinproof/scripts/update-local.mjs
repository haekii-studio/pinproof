#!/usr/bin/env node
// 최신 main 을 받아 확장프로그램을 빌드하고, 빌드 결과의 버전과 커밋이 소스와 같은지 확인한다.
// 사용법(저장소 루트): node .claude/skills/update-pinproof/scripts/update-local.mjs
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const out = path.join(root, 'apps/extension/.output/chrome-mv3');

const read = (command) => execSync(command, { cwd: root, encoding: 'utf8' }).trim();
const succeeds = (command) => {
  try {
    execSync(command, { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const stop = (message) => {
  console.error(`중단: ${message}`);
  process.exit(1);
};
const run = (command) => {
  console.log(`$ ${command}`);
  try {
    execSync(command, { cwd: root, stdio: 'inherit' });
  } catch {
    stop(`"${command}" 이 실패했습니다.`);
  }
};
const versionOf = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).version : '없음');

// 클라우드 세션의 컨테이너에서 빌드해도 사용자 컴퓨터의 Chrome 에는 반영되지 않는다
if (process.env.CLAUDE_CODE_REMOTE === 'true') {
  stop('클라우드 세션에서는 빌드하지 않습니다. Chrome 이 돌아가는 컴퓨터의 저장소 폴더에서 실행하세요.');
}

const branch = read('git branch --show-current');
if (branch !== 'main') stop(`지금 브랜치가 main 이 아닙니다(${branch || '브랜치 없음'}).`);
const changes = read('git status --porcelain');
if (changes) stop(`커밋하지 않은 변경이 있습니다.\n${changes}`);

const before = versionOf(path.join(out, 'manifest.json'));
run('git pull --ff-only origin main');
// 직접 pull 해 둔 경우도 있으므로 이번 pull 의 변경 대신 설치된 패키지가 잠금 파일과 맞는지 본다
if (!succeeds('npm ls --all')) run('npm ci');
run('npm run build:ext');

const version = versionOf(path.join(root, 'apps/extension/package.json'));
const built = versionOf(path.join(out, 'manifest.json'));
const commit = read('git rev-parse --short=7 HEAD');
const chunks = path.join(out, 'chunks');
const hasCommit = fs.readdirSync(chunks).some((file) => fs.readFileSync(path.join(chunks, file), 'utf8').includes(commit));
if (built !== version || !hasCommit) stop(`빌드 결과가 소스와 다릅니다. 소스 ${version} · ${commit}, 빌드 ${built}`);

console.log(`\n이전 빌드: ${before}\n새 빌드: ${version} · ${commit}\n폴더: ${out}`);
if (before === '없음') {
  console.log('\n처음 빌드했습니다. chrome://extensions 에서 개발자 모드를 켜고 "압축해제된 확장 프로그램 로드" 로 위 폴더를 고르세요.');
}
