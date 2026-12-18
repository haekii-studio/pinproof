#!/usr/bin/env node
// 사용법: node apps/runner/bin/pinproof-runner.mjs <명령>
import path from 'node:path';
import { installHost, uninstallHost } from '../src/native.mjs';
import { findServers } from '../src/servers.mjs';
import { watchCommand } from '../src/watch.mjs';
import { acquireLock, configPath, createRunner, linkProject, loadConfig, saveConfig, unlinkProject, VERSION } from '../src/runner.mjs';

const POLL_MS = 1500;

const HELP = `PinProof 러너 ${VERSION}

  link [폴더]          프로젝트를 연결한다(기본: 지금 폴더). PinProof 패널에서 먼저 연결한 폴더여야 한다
  unlink [폴더]        연결을 끊는다
  list                 설정 파일 위치, 고른 에이전트, 연결한 프로젝트
  agent [이름]         요청을 처리할 에이전트를 고른다(설정의 agents 에 있는 이름)
  start                요청을 기다리며 처리한다(Ctrl+C 로 끈다)
  watch <폴더> <요청>   요청 하나의 진행을 보여 준다. 처리 중에 Ctrl+C 를 누르면 멈추고 같은 세션을 대화형으로 연다
  servers [폴더]       워크트리마다 켜진 개발 서버의 포트(검수 촬영이 쓰는 값)
  install-host         Chrome 에 러너를 등록한다. 패널이 필요할 때 러너를 켜고, 폴더 연결도 패널에서 한다
  uninstall-host       Chrome 등록을 지운다`;

const [command = 'help', arg, arg2] = process.argv.slice(2);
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

function installHostCommand() {
  const { launcher, dirs, stopped } = installHost();
  console.log(`Chrome 에 러너를 등록했습니다. 이제 PinProof 패널이 필요할 때 러너를 켭니다.\n  실행 파일: ${launcher}\n  등록: ${dirs.join(', ')}`);
  if (stopped) console.log(`떠 있던 러너(pid ${stopped})를 껐습니다. 패널을 다시 열면 새 버전으로 켜집니다.`);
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
    case 'servers':
      for (const w of findServers(path.resolve(arg ?? '.'))) {
        console.log(`${w.main ? '*' : ' '} ${w.branch ?? '(분리된 HEAD)'}  ${w.folder}  ${w.servers.map((s) => `${s.port}${s.dir ? ` (${s.dir})` : ''}`).join(', ') || '서버 없음'}`);
      }
      break;
    case 'watch':
      process.exitCode = await watchCommand(arg, arg2);
      break;
    case 'install-host':
      installHostCommand();
      break;
    case 'uninstall-host': {
      const { stopped } = uninstallHost();
      console.log(`Chrome 등록을 지웠습니다.${stopped ? ` 떠 있던 러너(pid ${stopped})를 껐습니다.` : ''}`);
      break;
    }
    default:
      console.log(HELP);
  }
} catch (e) {
  console.error(`중단: ${e.message}`);
  process.exitCode = 1;
}
