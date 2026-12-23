#!/usr/bin/env node
// 사용법: node apps/server/bin/pinproof-server.mjs <명령>. 설정은 환경 변수로 한다(docs/architecture/server.md).
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BRAND } from '../../../packages/shared/src/brand.mjs';
import { loadConfig, resolveToken } from '../src/config.mjs';
import { openDb, restoreDb } from '../src/db.mjs';
import { createServer } from '../src/server.mjs';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const DAY_MS = 24 * 60 * 60 * 1000;

const HELP = `${BRAND} 서버 ${VERSION}

  start                      사건을 받는 서버를 켠다(기본 명령, Ctrl+C 로 끈다)
  token [--rotate]           확장프로그램에 넣을 토큰을 보여 준다. --rotate 는 새로 만든다(켜 둔 서버는 다시 켜야 바뀜)
  delete-install <설치 id>   그 설치 id 로 받은 사건을 모두 지운다
  backup [파일]              켜 둔 채로 DB 를 한 파일로 떠 둔다. 파일을 안 적으면 데이터 폴더의 backups/ 에 만든다
  restore <파일>             backup 으로 떠 둔 파일을 DB 로 되살린다. 서버를 끈 뒤에 쓰고, 지금 DB 는 backups/ 에 남긴다`;

const [command = 'start', arg] = process.argv.slice(2);
/** 파일 이름에 넣는 UTC 시각, 예: 20261220-120345 */
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const say = (/** @type {string} */ text) => console.log(`[${new Date().toISOString()}] ${text}`);

function start() {
  const config = loadConfig();
  const { token, source } = resolveToken(config);
  const store = openDb(config.dbPath);
  const server = createServer({
    store,
    token,
    version: VERSION,
    limits: config.limits,
    trustProxy: config.trustProxy,
    webOrigins: config.webOrigins,
    log: say,
    onError: (err) => say(`오류: ${err instanceof Error ? err.stack : String(err)}`),
  });

  const prune = () => {
    if (!config.retentionDays) return;
    const removed = store.prune(new Date(Date.now() - config.retentionDays * DAY_MS).toISOString());
    if (removed) say(`보관 기간(${config.retentionDays}일)이 지난 사건 ${removed}건을 지웠습니다`);
  };
  prune();
  const pruneTimer = setInterval(prune, DAY_MS);
  pruneTimer.unref();

  server.listen(config.port, config.host, () => {
    say(`${BRAND} 서버 ${VERSION} · http://${config.host}:${config.port} · 데이터 ${config.dataDir} · 사건 ${store.count()}건`);
    if (source === 'created') say(`토큰을 새로 만들었습니다. 확장프로그램에 넣을 토큰: ${token}`);
    else say(`토큰: ${source === 'env' ? 'PINPROOF_TOKEN' : '데이터 폴더의 token 파일'} (보려면 token 명령)`);
  });

  const shutdown = () => {
    say('서버를 끕니다.');
    server.close(() => {
      store.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

function main() {
  switch (command) {
    case 'start':
      return start();
    case 'token': {
      const config = loadConfig();
      const rotate = arg === '--rotate';
      if (rotate && config.envToken) throw new Error('PINPROOF_TOKEN 으로 토큰을 정했습니다. 그 값을 바꿔 주세요.');
      const { token, source } = resolveToken(config, { rotate });
      console.log(token);
      if (source === 'created') console.error('새 토큰을 만들었습니다. 켜 둔 서버는 다시 켜야 이 토큰을 씁니다.');
      return;
    }
    case 'delete-install': {
      if (!arg) throw new Error('지울 설치 id 를 적어 주세요.');
      const store = openDb(loadConfig().dbPath);
      console.log(`사건 ${store.deleteInstall(arg)}건을 지웠습니다.`);
      store.close();
      return;
    }
    case 'backup': {
      const config = loadConfig();
      if (!existsSync(config.dbPath)) throw new Error(`DB 가 없습니다: ${config.dbPath}`);
      const file = resolve(arg || join(config.dataDir, 'backups', `pinproof-${stamp()}.db`));
      if (existsSync(file)) throw new Error(`이미 있는 파일입니다: ${file}`);
      mkdirSync(resolve(file, '..'), { recursive: true });
      const store = openDb(config.dbPath);
      try {
        store.backup(file);
        console.log(`사건 ${store.count()}건을 떠 두었습니다: ${file}`);
      } finally {
        store.close();
      }
      return;
    }
    case 'restore': {
      if (!arg) throw new Error('되살릴 파일을 적어 주세요.');
      const source = resolve(arg);
      if (!existsSync(source)) throw new Error(`없는 파일입니다: ${source}`);
      const config = loadConfig();
      const keepPath = join(config.dataDir, 'backups', `before-restore-${stamp()}.db`);
      mkdirSync(join(config.dataDir, 'backups'), { recursive: true });
      const { count, kept } = restoreDb(source, config.dbPath, keepPath);
      console.log(`사건 ${count}건을 되살렸습니다: ${config.dbPath}`);
      if (kept) console.log(`이전 DB 는 여기에 남겼습니다: ${keepPath}`);
      return;
    }
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      return;
    default:
      console.error(`알 수 없는 명령: ${command}\n\n${HELP}`);
      process.exit(1);
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
