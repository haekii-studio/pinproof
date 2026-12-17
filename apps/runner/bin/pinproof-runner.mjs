#!/usr/bin/env node
// 사용법: node apps/runner/bin/pinproof-runner.mjs <명령>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireLock, configPath, createRunner, linkProject, loadConfig, runnerHome, saveConfig, unlinkProject, VERSION } from '../src/runner.mjs';

const POLL_MS = 1500;
const LABEL = 'dev.pinproof.runner';
const plistPath = () => path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);

const HELP = `PinProof 러너 ${VERSION}

  link [폴더]          프로젝트를 연결한다(기본: 지금 폴더). PinProof 패널에서 먼저 연결한 폴더여야 한다
  unlink [폴더]        연결을 끊는다
  list                 설정 파일 위치, 고른 에이전트, 연결한 프로젝트
  agent [이름]         요청을 처리할 에이전트를 고른다(설정의 agents 에 있는 이름)
  start                요청을 기다리며 처리한다(Ctrl+C 로 끈다)
  install-service      macOS: 로그인할 때 러너가 자동으로 켜지게 한다
  uninstall-service    macOS: 자동 실행을 끈다`;

const [command = 'help', arg] = process.argv.slice(2);
const say = (text) => console.log(`[${new Date().toLocaleTimeString()}] ${text}`);

function showList() {
  const config = loadConfig();
  console.log(`설정: ${configPath()}`);
  console.log(`에이전트: ${config.agent} (${Object.keys(config.agents).join(', ')})`);
  console.log(config.projects.length ? `프로젝트:\n${config.projects.map((p) => `  ${p}`).join('\n')}` : '프로젝트: 없음 (link 로 연결)');
}

async function start() {
  const release = acquireLock();
  const runner = createRunner({ log: say });
  const config = loadConfig();
  say(`러너 ${VERSION} 시작 · 에이전트 ${config.agent} · 프로젝트 ${config.projects.length}개`);
  if (config.projects.length === 0) say('연결한 프로젝트가 없습니다. "link <폴더>" 로 연결하세요.');
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    runner.stop();
    release();
    say('러너를 끕니다.');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  for (;;) {
    // 실행을 시작만 하고 기다리지 않는다. 다른 프로젝트의 요청과 연결 표시는 그동안에도 돈다
    runner.tick().catch((e) => say(`오류: ${e.message}`));
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

function installService() {
  if (process.platform !== 'darwin') throw new Error('자동 실행 등록은 지금 macOS 만 지원합니다. 다른 OS 에서는 start 를 직접 실행하세요.');
  const script = fileURLToPath(import.meta.url);
  const logFile = path.join(runnerHome(), 'runner.log');
  const xml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  // launchd 는 로그인 셸의 PATH 를 모르므로, 에이전트 CLI 를 찾을 수 있게 지금 PATH 를 그대로 넘긴다
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(process.execPath)}</string>
    <string>${xml(script)}</string>
    <string>start</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${xml(process.env.PATH ?? '')}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${xml(logFile)}</string>
  <key>StandardErrorPath</key><string>${xml(logFile)}</string>
</dict>
</plist>
`;
  fs.mkdirSync(path.dirname(plistPath()), { recursive: true });
  fs.mkdirSync(runnerHome(), { recursive: true });
  fs.writeFileSync(plistPath(), plist);
  const domain = `gui/${process.getuid()}`;
  try {
    execFileSync('launchctl', ['bootout', domain, plistPath()], { stdio: 'ignore' });
  } catch {
    /* 처음 등록하면 내릴 것이 없다 */
  }
  execFileSync('launchctl', ['bootstrap', domain, plistPath()], { stdio: 'inherit' });
  console.log(`등록했습니다. 로그인할 때마다 러너가 켜집니다.\n  설정: ${plistPath()}\n  로그: ${logFile}`);
}

function uninstallService() {
  if (process.platform !== 'darwin') throw new Error('자동 실행 등록은 지금 macOS 만 지원합니다.');
  try {
    execFileSync('launchctl', ['bootout', `gui/${process.getuid()}`, plistPath()], { stdio: 'ignore' });
  } catch {
    /* 이미 내려가 있다 */
  }
  fs.rmSync(plistPath(), { force: true });
  console.log('자동 실행을 껐습니다.');
}

try {
  switch (command) {
    case 'link':
      console.log(`연결했습니다: ${linkProject(arg ?? process.cwd())}`);
      break;
    case 'unlink':
      console.log(`연결을 끊었습니다: ${unlinkProject(arg ?? process.cwd())}`);
      break;
    case 'list':
      showList();
      break;
    case 'agent': {
      const config = loadConfig();
      if (!arg) {
        console.log(config.agent);
        break;
      }
      if (!config.agents[arg]) throw new Error(`설정에 "${arg}" 에이전트가 없습니다. ${configPath()} 의 agents 에 실행 방법을 먼저 적으세요.`);
      saveConfig({ ...config, agent: arg });
      console.log(`에이전트를 ${arg} 로 바꿨습니다. 켜져 있는 러너는 다음 요청부터 적용합니다.`);
      break;
    }
    case 'start':
      await start();
      break;
    case 'install-service':
      installService();
      break;
    case 'uninstall-service':
      uninstallService();
      break;
    default:
      console.log(HELP);
  }
} catch (e) {
  console.error(`중단: ${e.message}`);
  process.exitCode = 1;
}
