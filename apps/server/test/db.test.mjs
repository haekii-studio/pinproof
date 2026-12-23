import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, restoreDb, SCHEMA_VERSION } from '../src/db.mjs';
import { normalizeEvent } from '../src/fields.mjs';
import { handoff } from './helpers.mjs';

const stored = (o) => /** @type {any} */ (normalizeEvent(handoff(o))).event;

test('같은 사건 id 는 한 번만 남고, 같은 uid 의 다른 사건은 모두 남는다', () => {
  const store = openDb(':memory:');
  const first = stored();
  const again = stored({ uid: first.uid, previousRejection: { type: 'unchanged' } });
  assert.deepEqual(store.insertEvents([first, again], '2026-12-20T01:00:00.000Z'), { accepted: 2, duplicate: 0 });
  assert.deepEqual(store.insertEvents([first], '2026-12-20T01:01:00.000Z'), { accepted: 0, duplicate: 1 });
  const rows = store.db.prepare('SELECT id, rejection_type FROM events WHERE uid = ? ORDER BY rejection_type').all(first.uid);
  assert.equal(rows.length, 2);
  store.close();
});

test('설치 id 로 지우면 그 설치의 사건만 지운다', () => {
  const store = openDb(':memory:');
  const other = '99999999-2222-4333-8444-555555555555';
  store.insertEvents([stored(), stored(), stored({ installId: other })], '2026-12-20T01:00:00.000Z');
  assert.equal(store.deleteInstall('11111111-2222-4333-8444-555555555555'), 2);
  assert.equal(store.count(), 1);
  store.close();
});

test('보관 기간이 지난 사건을 지운다', () => {
  const store = openDb(':memory:');
  store.insertEvents([stored()], '2026-01-01T00:00:00.000Z');
  store.insertEvents([stored()], '2026-12-01T00:00:00.000Z');
  assert.equal(store.prune('2026-06-01T00:00:00.000Z'), 1);
  assert.equal(store.count(), 1);
  store.close();
});

test('코드값이 아닌 값은 DB 가 막는다', () => {
  const store = openDb(':memory:');
  assert.throws(() => store.insertEvents([{ ...stored(), kind: 'video' }], '2026-12-20T01:00:00.000Z'), /CHECK/);
  assert.equal(store.count(), 0, '트랜잭션이 되돌려짐');
  store.close();
});

test('파일 DB 를 다시 열어도 스키마를 그대로 쓰고, 더 새 스키마는 열지 않는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinproof-server-'));
  try {
    const path = join(dir, 'pinproof.db');
    const store = openDb(path);
    store.insertEvents([stored()], '2026-12-20T01:00:00.000Z');
    store.close();
    const again = openDb(path);
    assert.equal(again.count(), 1);
    again.close();

    const raw = new DatabaseSync(path);
    raw.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    raw.close();
    assert.throws(() => openDb(path), /새 버전/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('backup 은 켜 둔 DB 의 사건을 새 파일로 떠 두고, 있는 파일은 덮어쓰지 않는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinproof-backup-'));
  try {
    const store = openDb(join(dir, 'pinproof.db'));
    store.insertEvents([stored(), stored()], '2026-12-20T01:00:00.000Z');
    const file = join(dir, 'copy.db');
    store.backup(file);
    assert.throws(() => store.backup(file));
    store.close();
    const copy = openDb(file);
    assert.equal(copy.count(), 2);
    copy.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('restore 는 떠 둔 파일로 DB 를 바꾸고, 지금 DB 를 먼저 떠 둔다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinproof-restore-'));
  try {
    const dbPath = join(dir, 'pinproof.db');
    const old = openDb(join(dir, 'old.db'));
    old.insertEvents([stored(), stored(), stored()], '2026-12-20T01:00:00.000Z');
    old.backup(join(dir, 'saved.db'));
    old.close();

    const current = openDb(dbPath);
    current.insertEvents([stored()], '2026-12-20T02:00:00.000Z');
    current.close();

    assert.deepEqual(restoreDb(join(dir, 'saved.db'), dbPath, join(dir, 'kept.db')), { count: 3, kept: true });
    const kept = openDb(join(dir, 'kept.db'));
    assert.equal(kept.count(), 1);
    kept.close();

    writeFileSync(join(dir, 'not-db.db'), 'hello');
    assert.throws(() => restoreDb(join(dir, 'not-db.db'), dbPath, join(dir, 'kept2.db')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
