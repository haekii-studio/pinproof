// PINProof 서버의 DB. SQLite 로 시작하고, 열 타입은 TEXT · INTEGER 만 써서 Postgres 로 그대로 옮길 수 있게 둔다
// (todo/plan-db-ready-items.md "타입 기준"). 스키마 버전은 PRAGMA user_version 에 둔다.

import { DatabaseSync } from 'node:sqlite';
import { EVENT_TYPES, KINDS, ENVS, VIAS, REJECTION_TYPES } from './fields.mjs';

/** @param {string[]} list */
const inList = (list) => list.map((v) => `'${v}'`).join(', ');

/** 버전마다 한 번씩 돌리는 스키마 변경. 끝에 더하기만 하고 앞의 것은 고치지 않는다 */
const MIGRATIONS = [
  `CREATE TABLE events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN (${inList(EVENT_TYPES)})),
    uid TEXT NOT NULL,
    install_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    memo TEXT NOT NULL,
    expected TEXT,
    kind TEXT NOT NULL CHECK (kind IN (${inList(KINDS)})),
    target_text TEXT,
    target_tag TEXT,
    category TEXT,
    rejection_type TEXT CHECK (rejection_type IN (${inList(REJECTION_TYPES)})),
    rejection_memo TEXT,
    env TEXT CHECK (env IN (${inList(ENVS)})),
    via TEXT CHECK (via IN (${inList(VIAS)})),
    agent TEXT
  ) STRICT;
  CREATE INDEX events_uid ON events (uid, occurred_at);
  CREATE INDEX events_install ON events (install_id);
  CREATE INDEX events_received ON events (received_at);`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/**
 * DB 를 열고 스키마를 최신으로 올린다.
 * @param {string} path 파일 경로, 시험에서는 ':memory:'
 */
export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const current = /** @type {{ user_version: number }} */ (db.prepare('PRAGMA user_version').get()).user_version;
  if (current > SCHEMA_VERSION) {
    db.close();
    throw new Error(`DB 스키마 ${current} 가 이 서버(${SCHEMA_VERSION})보다 새 버전입니다. 서버를 새 버전으로 바꿔 주세요.`);
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  return createStore(db);
}

/** @param {DatabaseSync} db */
function createStore(db) {
  const insert = db.prepare(`INSERT INTO events (
      id, type, uid, install_id, occurred_at, received_at, memo, expected, kind,
      target_text, target_tag, category, rejection_type, rejection_memo, env, via, agent
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING`);
  const deleteInstallStmt = db.prepare('DELETE FROM events WHERE install_id = ?');
  const pruneStmt = db.prepare('DELETE FROM events WHERE received_at < ?');
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM events');

  return {
    db,
    /**
     * 사건을 한 트랜잭션으로 넣는다. 이미 있는 사건 id 는 건너뛴다(재시도로 두 번 와도 하나만 남음).
     * @param {import('./fields.mjs').StoredEvent[]} events
     * @param {string} receivedAt
     * @returns {{ accepted: number, duplicate: number }}
     */
    insertEvents(events, receivedAt) {
      let accepted = 0;
      db.exec('BEGIN');
      try {
        for (const e of events) {
          const { changes } = insert.run(
            e.id, e.type, e.uid, e.installId, e.at, receivedAt, e.memo, e.expected, e.kind,
            e.targetText, e.targetTag, e.category, e.rejectionType, e.rejectionMemo, e.env, e.via, e.agent,
          );
          accepted += Number(changes);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { accepted, duplicate: events.length - accepted };
    },
    /** 설치 id 로 보낸 사건을 모두 지운다. 지운 수를 돌려준다 @param {string} installId */
    deleteInstall(installId) {
      return Number(deleteInstallStmt.run(installId.toLowerCase()).changes);
    },
    /** 받은 시각이 before 보다 이른 사건을 지운다 @param {string} before */
    prune(before) {
      return Number(pruneStmt.run(before).changes);
    },
    count() {
      return Number(/** @type {{ n: number }} */ (countStmt.get()).n);
    },
    close() {
      db.close();
    },
  };
}

/** @typedef {ReturnType<typeof openDb>} Store */
