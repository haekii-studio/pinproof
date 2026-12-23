import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, resolveToken } from '../src/config.mjs';

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'pinproof-server-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('토큰이 없으면 만들어 데이터 폴더에 남기고, 다음에는 그것을 쓴다', () =>
  withDir((dir) => {
    const first = resolveToken({ dataDir: dir, envToken: '' });
    assert.equal(first.source, 'created');
    assert.ok(first.token.length >= 40);
    assert.equal(statSync(join(dir, 'token')).mode & 0o777, 0o600);
    assert.deepEqual(resolveToken({ dataDir: dir, envToken: '' }), { token: first.token, source: 'file' });
    const rotated = resolveToken({ dataDir: dir, envToken: '' }, { rotate: true });
    assert.notEqual(rotated.token, first.token);
    assert.equal(readFileSync(join(dir, 'token'), 'utf8').trim(), rotated.token);
  }));

test('PINPROOF_TOKEN 이 있으면 그것을 쓰고, 짧으면 받지 않는다', () =>
  withDir((dir) => {
    assert.deepEqual(resolveToken({ dataDir: dir, envToken: 'x'.repeat(24) }), { token: 'x'.repeat(24), source: 'env' });
    assert.throws(() => resolveToken({ dataDir: dir, envToken: 'short' }), /24자/);
  }));

test('환경 변수를 읽고, 잘못된 숫자는 받지 않는다', () => {
  const c = loadConfig({ PINPROOF_DATA_DIR: '/srv/pinproof', PINPROOF_PORT: '9000', PINPROOF_RETENTION_DAYS: '365', PINPROOF_TRUST_PROXY: '1' });
  assert.equal(c.port, 9000);
  assert.equal(c.dbPath, '/srv/pinproof/pinproof.db');
  assert.equal(c.retentionDays, 365);
  assert.equal(c.trustProxy, true);
  assert.equal(loadConfig({}).port, 8787);
  assert.throws(() => loadConfig({ PINPROOF_PORT: 'abc' }), /PINPROOF_PORT/);
});

test('웹 출처를 쉼표로 받고, 출처가 아닌 값은 받지 않는다', () => {
  assert.deepEqual(loadConfig({}).webOrigins, ['http://localhost:4420', 'http://127.0.0.1:4420']);
  assert.deepEqual(loadConfig({ PINPROOF_WEB_ORIGINS: 'https://a.example/, http://b:4420' }).webOrigins, ['https://a.example', 'http://b:4420']);
  for (const bad of ['*', 'https://a.example/archive', 'https://*.example', 'null']) {
    assert.throws(() => loadConfig({ PINPROOF_WEB_ORIGINS: bad }), /PINPROOF_WEB_ORIGINS/);
  }
});
