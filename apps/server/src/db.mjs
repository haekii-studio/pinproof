// PINProof 서버의 DB. SQLite 로 시작하고, 열 타입은 TEXT · INTEGER 만 써서 Postgres 로 그대로 옮길 수 있게 둔다
// (todo/plan-db-ready-items.md "타입 기준"). 스키마 버전은 PRAGMA user_version 에 둔다.

import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, rmSync } from 'node:fs';
import { KINDS, ENVS, VIAS, REJECTION_TYPES, VERDICT_RESULTS } from './fields.mjs';

/** @param {string[]} list */
const inList = (list) => list.map((v) => `'${v}'`).join(', ');

/** 버전마다 한 번씩 돌리는 스키마 변경. 끝에 더하기만 하고 앞의 것은 고치지 않는다 */
const MIGRATIONS = [
  `CREATE TABLE events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('handoff')),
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
  `CREATE TABLE verdicts (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    install_id TEXT NOT NULL,
    handoff_id TEXT,
    occurred_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    result TEXT NOT NULL CHECK (result IN (${inList(VERDICT_RESULTS)})),
    rejection_type TEXT CHECK (rejection_type IN (${inList(REJECTION_TYPES)})),
    rejection_memo TEXT,
    undone_at TEXT
  ) STRICT;
  CREATE INDEX verdicts_handoff ON verdicts (handoff_id);
  CREATE INDEX verdicts_uid ON verdicts (uid);
  CREATE INDEX verdicts_install ON verdicts (install_id);
  CREATE INDEX verdicts_received ON verdicts (received_at);`,
  'ALTER TABLE verdicts ADD COLUMN cause TEXT;',
  // 적용한 규칙: [{"name":"…","version":1}]. 빈 배열은 쓴 규칙이 없음, NULL 은 기록 없음
  'ALTER TABLE verdicts ADD COLUMN rules TEXT;',
  // 수정 기록. fixed_minute 은 처리한 시각을 분으로 내린 초(UTC). 같은 항목의 같은 분은 한 번만 남는다
  `CREATE TABLE fixes (
    id TEXT PRIMARY KEY,
    uid TEXT,
    fixed_at TEXT NOT NULL,
    fixed_minute INTEGER NOT NULL,
    received_at TEXT NOT NULL,
    problem TEXT,
    cause TEXT NOT NULL,
    summary TEXT NOT NULL,
    changes TEXT NOT NULL,
    files INTEGER,
    lines_added INTEGER,
    lines_removed INTEGER,
    rules TEXT,
    agent TEXT
  ) STRICT;
  CREATE UNIQUE INDEX fixes_item ON fixes (uid, fixed_minute) WHERE uid IS NOT NULL;
  CREATE INDEX fixes_received ON fixes (received_at);`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** 넘김마다 그 넘김을 검수한 마지막 판정을 붙인 표. 되돌린 판정은 붙이지 않는다 */
const HANDOFFS = `(SELECT e.*, v.result AS verdict, v.rejection_type AS verdict_rejection_type, v.rejection_memo AS verdict_rejection_memo, v.occurred_at AS verdict_at, v.cause AS cause, v.rules AS rules
  FROM events e LEFT JOIN verdicts v ON v.id = (
    SELECT id FROM verdicts WHERE handoff_id = e.id AND undone_at IS NULL ORDER BY received_at DESC, occurred_at DESC LIMIT 1
  )) AS handoffs`;

/** 넘김에 적용한 규칙마다 한 줄. 규칙을 여럿 쓴 넘김은 규칙마다 나온다 */
const RULE_USES = `(SELECT handoffs.*, json_extract(used.value, '$.name') || ' v' || json_extract(used.value, '$.version') AS rule
  FROM ${HANDOFFS}, json_each(handoffs.rules) AS used) AS rule_uses`;

/**
 * 수정마다 그 수정이 답한 넘김과, 그 수정을 검수한 판정을 붙인 표. 도착 순서와 상관없게 읽을 때 시각으로 잇는다.
 * - 넘김: 수정보다 늦지 않은 마지막 넘김(수정 시각은 분까지라 같은 분은 앞선 것으로 본다)
 * - 판정: 수정 뒤의 첫 판정. 그 사이에 다른 수정이나 새 넘김이 있으면 그쪽의 판정이므로 붙이지 않는다
 */
const FIXES = `(SELECT f.*, v.result AS verdict, v.rejection_type AS verdict_rejection_type, v.rejection_memo AS verdict_rejection_memo, v.occurred_at AS verdict_at,
    (SELECT id FROM events WHERE uid = f.uid AND unixepoch(occurred_at) < f.fixed_minute + 60 ORDER BY unixepoch(occurred_at) DESC, received_at DESC LIMIT 1) AS handoff_id
  FROM fixes f LEFT JOIN verdicts v ON v.id = (
    SELECT id FROM verdicts WHERE uid = f.uid AND undone_at IS NULL AND unixepoch(occurred_at) >= f.fixed_minute ORDER BY unixepoch(occurred_at), received_at LIMIT 1
  ) AND NOT EXISTS (SELECT 1 FROM fixes n WHERE n.uid = f.uid AND n.fixed_minute > f.fixed_minute AND n.fixed_minute <= unixepoch(v.occurred_at))
    AND NOT EXISTS (SELECT 1 FROM events e WHERE e.uid = f.uid AND unixepoch(e.occurred_at) >= f.fixed_minute + 60 AND unixepoch(e.occurred_at) <= unixepoch(v.occurred_at))
  ) AS fixes_view`;

/** 항목 없는 수정을 다시 부른 것으로 보는 시간 */
const SAME_FIX_MS = 10 * 60_000;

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

/**
 * backup 으로 떠 둔 파일을 DB 자리에 되살린다. 서버를 끈 뒤에 쓴다.
 * 지금 DB 가 있으면 keepPath 에 먼저 떠 두고 지운다.
 * @param {string} source 되살릴 파일
 * @param {string} dbPath 서버가 쓰는 DB 경로
 * @param {string} keepPath 지금 DB 를 떠 둘 경로
 * @returns {{ count: number, kept: boolean }}
 */
export function restoreDb(source, dbPath, keepPath) {
  const check = new DatabaseSync(source, { readOnly: true });
  try {
    const { user_version: version } = /** @type {{ user_version: number }} */ (check.prepare('PRAGMA user_version').get());
    const table = check.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'events'").get();
    if (!table || version < 1) throw new Error(`PINProof 서버 DB 가 아닙니다: ${source}`);
    if (version > SCHEMA_VERSION) throw new Error(`DB 스키마 ${version} 가 이 서버(${SCHEMA_VERSION})보다 새 버전입니다. 서버를 새 버전으로 바꿔 주세요.`);
  } finally {
    check.close();
  }
  const kept = existsSync(dbPath);
  if (kept) {
    const current = openDb(dbPath);
    current.backup(keepPath);
    current.close();
    for (const suffix of ['', '-wal', '-shm']) rmSync(dbPath + suffix, { force: true });
  }
  copyFileSync(source, dbPath);
  const store = openDb(dbPath);
  const count = store.count();
  store.close();
  return { count, kept };
}

/** @param {DatabaseSync} db */
function createStore(db) {
  const insert = db.prepare(`INSERT INTO events (
      id, type, uid, install_id, occurred_at, received_at, memo, expected, kind,
      target_text, target_tag, category, rejection_type, rejection_memo, env, via, agent
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING`);
  const insertVerdict = db.prepare(`INSERT INTO verdicts (
      id, uid, install_id, handoff_id, occurred_at, received_at, result, rejection_type, rejection_memo, cause, rules
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING`);
  const undoVerdict = db.prepare('UPDATE verdicts SET undone_at = ? WHERE id = ? AND install_id = ? AND undone_at IS NULL');
  const handoffTimes = db.prepare('SELECT id, occurred_at FROM events WHERE uid = ? ORDER BY received_at');
  const deleteInstallStmts = ['events', 'verdicts'].map((t) => db.prepare(`DELETE FROM ${t} WHERE install_id = ?`));
  // 수정 기록에는 설치 id 가 없어, 그 설치가 넘기거나 검수한 항목의 것을 지운다. 넘김 · 판정보다 먼저 지워야 한다
  const deleteInstallFixes = db.prepare('DELETE FROM fixes WHERE uid IN (SELECT uid FROM events WHERE install_id = ?1 UNION SELECT uid FROM verdicts WHERE install_id = ?1)');
  const insertFix = db.prepare(`INSERT INTO fixes (
      id, uid, fixed_at, fixed_minute, received_at, problem, cause, summary, changes, files, lines_added, lines_removed, rules, agent
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const sameItemFix = db.prepare('SELECT id FROM fixes WHERE uid = ? AND fixed_minute = ?');
  const sameLooseFix = db.prepare('SELECT id FROM fixes WHERE uid IS NULL AND problem = ? AND cause = ? AND summary = ? AND received_at >= ?');
  const pruneStmts = ['events', 'verdicts', 'fixes'].map((t) => db.prepare(`DELETE FROM ${t} WHERE received_at < ?`));
  const countStmt = db.prepare('SELECT (SELECT COUNT(*) FROM events) + (SELECT COUNT(*) FROM verdicts) + (SELECT COUNT(*) FROM fixes) AS n');

  /**
   * 판정이 검수한 넘김: 같은 항목의, 판정보다 늦지 않은 마지막 넘김. 시간대가 다를 수 있어 글자가 아니라 시각으로 견준다
   * @param {import('./fields.mjs').StoredVerdict} v
   */
  function handoffOf(v) {
    /** @type {{ id: string, at: number } | null} */
    let last = null;
    for (const row of /** @type {{ id: string, occurred_at: string }[]} */ (handoffTimes.all(v.uid))) {
      const at = Date.parse(row.occurred_at);
      if (at <= Date.parse(v.at) && (!last || at >= last.at)) last = { id: row.id, at };
    }
    return last?.id ?? null;
  }

  /** 사건 하나를 넣고 바뀐 줄 수를 돌려준다 @param {import('./fields.mjs').StoredEvent} e @param {string} receivedAt */
  function insertOne(e, receivedAt) {
    if (e.type === 'verdict') return insertVerdict.run(e.id, e.uid, e.installId, handoffOf(e), e.at, receivedAt, e.result, e.rejectionType, e.rejectionMemo, e.cause, e.rules && JSON.stringify(e.rules)).changes;
    if (e.type === 'verdict_undone') return undoVerdict.run(e.at, e.verdictId, e.installId).changes;
    return insert.run(
      e.id, e.type, e.uid, e.installId, e.at, receivedAt, e.memo, e.expected, e.kind,
      e.targetText, e.targetTag, e.category, e.rejectionType, e.rejectionMemo, e.env, e.via, e.agent,
    ).changes;
  }

  /**
   * 거르기 조건을 WHERE 절로 바꾼다. 값은 모두 자리표시자로 넘긴다.
   * @param {EventFilter} f
   */
  function where(f) {
    /** @type {string[]} */
    const clauses = [];
    /** @type {(string | number)[]} */
    const params = [];
    if (f.query) {
      const like = likeOf(f.query);
      clauses.push("(memo LIKE ? ESCAPE '\\' OR expected LIKE ? ESCAPE '\\' OR target_text LIKE ? ESCAPE '\\' OR rejection_memo LIKE ? ESCAPE '\\' OR verdict_rejection_memo LIKE ? ESCAPE '\\' OR cause LIKE ? ESCAPE '\\')");
      params.push(like, like, like, like, like, like);
    }
    for (const [key, column] of /** @type {const} */ ([
      ['category', 'category'],
      ['kind', 'kind'],
      ['env', 'env'],
      ['via', 'via'],
      ['agent', 'agent'],
      ['installId', 'install_id'],
      ['verdictRejectionType', 'verdict_rejection_type'],
    ])) {
      if (f[key]) {
        clauses.push(`${column} = ?`);
        params.push(f[key]);
      }
    }
    if (f.rejectionType === 'none') clauses.push('rejection_type IS NULL');
    else if (f.rejectionType === 'any') clauses.push('rejection_type IS NOT NULL');
    else if (f.rejectionType) {
      clauses.push('rejection_type = ?');
      params.push(f.rejectionType);
    }
    if (f.verdict === 'none') clauses.push('verdict IS NULL');
    else if (f.verdict) {
      clauses.push('verdict = ?');
      params.push(f.verdict);
    }
    if (f.cause) clauses.push(f.cause === 'none' ? 'cause IS NULL' : 'cause IS NOT NULL');
    if (f.rule === 'unknown') clauses.push('verdict IS NOT NULL AND rules IS NULL');
    else if (f.rule) {
      const rule = ruleClause(f.rule);
      clauses.push(rule.sql);
      params.push(...rule.params);
    }
    if (f.since) {
      clauses.push('received_at >= ?');
      params.push(f.since);
    }
    if (f.until) {
      clauses.push('received_at < ?');
      params.push(f.until);
    }
    return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
  }

  /** @param {FixFilter} f */
  function whereFix(f) {
    /** @type {string[]} */
    const clauses = [];
    /** @type {(string | number)[]} */
    const params = [];
    const add = (/** @type {string} */ sql, /** @type {(string | number)[]} */ ...values) => {
      clauses.push(sql);
      params.push(...values);
    };
    if (f.query) {
      const like = likeOf(f.query);
      add("(problem LIKE ? ESCAPE '\\' OR cause LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR verdict_rejection_memo LIKE ? ESCAPE '\\')", like, like, like, like);
    }
    if (f.item) add(f.item === 'none' ? 'uid IS NULL' : 'uid IS NOT NULL');
    if (f.verdict === 'none') add('verdict IS NULL');
    else if (f.verdict) add('verdict = ?', f.verdict);
    if (f.property) add("EXISTS (SELECT 1 FROM json_each(changes) AS c WHERE json_extract(c.value, '$.property') = ?)", f.property);
    if (f.rule === 'unknown') add('rules IS NULL');
    else if (f.rule) {
      const rule = ruleClause(f.rule);
      add(rule.sql, ...rule.params);
    }
    if (f.since) add('received_at >= ?', f.since);
    if (f.until) add('received_at < ?', f.until);
    return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
  }

  return {
    db,
    /**
     * 수정 하나를 남긴다. 같은 수정이 이미 있으면(같은 항목의 같은 분, 항목이 없으면 조금 전의 같은 글) 앞의 것을 그대로 둔다.
     * @param {import('./fields.mjs').Fix} fix
     * @param {string} receivedAt
     * @returns {{ id: string, duplicate: boolean }}
     */
    recordFix(fix, receivedAt) {
      const minute = Math.floor(Date.parse(fix.at) / 60_000) * 60;
      const same = /** @type {{ id: string } | undefined} */ (
        fix.uid === null
          ? sameLooseFix.get(fix.problem, fix.cause, fix.summary, new Date(Date.parse(receivedAt) - SAME_FIX_MS).toISOString())
          : sameItemFix.get(fix.uid, minute)
      );
      if (same) return { id: same.id, duplicate: true };
      const id = randomUUID();
      insertFix.run(
        id, fix.uid, fix.at, minute, receivedAt, fix.problem, fix.cause, fix.summary, JSON.stringify(fix.changes),
        fix.files, fix.linesAdded, fix.linesRemoved, fix.rules && JSON.stringify(fix.rules), fix.agent,
      );
      return { id, duplicate: false };
    },
    /** 항목 하나(uid)의 수정을 고친 순서대로 @param {string} uid @returns {FixRow[]} */
    itemFixes(uid) {
      return /** @type {FixRow[]} */ (db.prepare(`SELECT * FROM ${FIXES} WHERE uid = ? ORDER BY fixed_minute`).all(uid.toLowerCase()));
    },
    /**
     * 수정을 새것부터 읽는다. counts 는 같은 조건의 수를 검수 결과로 나눈 것이고, 항목 없는 수정은 판정이 없으므로 따로 센다
     * @param {FixFilter & { limit: number, offset: number }} f
     * @returns {{ counts: Record<'approved' | 'rejected' | 'unreviewed' | 'without_item', number>, fixes: FixRow[] }}
     */
    listFixes(f) {
      const w = whereFix(f);
      const counts = { approved: 0, rejected: 0, unreviewed: 0, without_item: 0 };
      const groups = /** @type {{ state: keyof typeof counts, n: number }[]} */ (
        db.prepare(`SELECT CASE WHEN uid IS NULL THEN 'without_item' ELSE COALESCE(verdict, 'unreviewed') END AS state, COUNT(*) AS n FROM ${FIXES} ${w.sql} GROUP BY state`).all(...w.params)
      );
      for (const g of groups) counts[g.state] = Number(g.n);
      const fixes = /** @type {FixRow[]} */ (db.prepare(`SELECT * FROM ${FIXES} ${w.sql} ORDER BY fixed_minute DESC, received_at DESC, id LIMIT ? OFFSET ?`).all(...w.params, f.limit, f.offset));
      return { counts, fixes };
    },
    /**
     * 사건을 새것부터 읽는다.
     * @param {EventFilter & { limit: number, offset?: number }} f
     * @returns {{ total: number, events: EventRow[] }}
     */
    listEvents(f) {
      const w = where(f);
      const total = Number(/** @type {{ n: number }} */ (db.prepare(`SELECT COUNT(*) AS n FROM ${HANDOFFS} ${w.sql}`).get(...w.params)).n);
      const events = /** @type {EventRow[]} */ (
        db.prepare(`SELECT * FROM ${HANDOFFS} ${w.sql} ORDER BY received_at DESC, occurred_at DESC, id LIMIT ? OFFSET ?`).all(...w.params, f.limit, f.offset ?? 0)
      );
      return { total, events };
    },
    /** 항목 하나(uid)의 사건을 넘긴 순서대로 @param {string} uid @returns {EventRow[]} */
    itemEvents(uid) {
      return /** @type {EventRow[]} */ (db.prepare(`SELECT * FROM ${HANDOFFS} WHERE uid = ? ORDER BY occurred_at, received_at, id`).all(uid.toLowerCase()));
    },
    /** 항목 하나(uid)의 검수 판정을 순서대로. 되돌린 것과 넘김을 찾지 못한 것도 있다 @param {string} uid @returns {VerdictRow[]} */
    itemVerdicts(uid) {
      return /** @type {VerdictRow[]} */ (db.prepare('SELECT * FROM verdicts WHERE uid = ? ORDER BY occurred_at, received_at, id').all(uid.toLowerCase()));
    },
    /**
     * 열 하나로 묶어 센다. 많은 것부터
     * @param {GroupBy} groupBy
     * @param {EventFilter & { limit: number }} f
     * @returns {{ value: string | null, count: number, items: number }[]}
     */
    countEvents(groupBy, f) {
      const column = GROUP_COLUMNS[groupBy];
      const w = where(f);
      return /** @type {any[]} */ (
        db
          .prepare(
            `SELECT ${column} AS value, COUNT(*) AS count, COUNT(DISTINCT uid) AS items FROM ${groupBy === 'rule' ? RULE_USES : HANDOFFS} ${w.sql} GROUP BY value ORDER BY count DESC, value LIMIT ?`,
          )
          .all(...w.params, f.limit)
      ).map((r) => ({ value: r.value, count: Number(r.count), items: Number(r.items) }));
    },
    /**
     * 사건을 한 트랜잭션으로 넣는다. 이미 있는 사건 id 와 이미 되돌린 판정은 건너뛴다(재시도로 두 번 와도 하나만 남음).
     * @param {import('./fields.mjs').StoredEvent[]} events
     * @param {string} receivedAt
     * @returns {{ accepted: number, duplicate: number }}
     */
    insertEvents(events, receivedAt) {
      let accepted = 0;
      db.exec('BEGIN');
      try {
        for (const e of events) accepted += Number(insertOne(e, receivedAt));
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { accepted, duplicate: events.length - accepted };
    },
    /** 설치 id 로 보낸 사건을 모두 지운다. 지운 수를 돌려준다 @param {string} installId */
    deleteInstall(installId) {
      const id = installId.toLowerCase();
      return [deleteInstallFixes, ...deleteInstallStmts].reduce((n, s) => n + Number(s.run(id).changes), 0);
    },
    /** 받은 시각이 before 보다 이른 사건을 지운다 @param {string} before */
    prune(before) {
      return pruneStmts.reduce((n, s) => n + Number(s.run(before).changes), 0);
    },
    /** 쌓인 넘김 · 판정 · 수정의 수 */
    count() {
      return Number(/** @type {{ n: number }} */ (countStmt.get()).n);
    },
    /**
     * 켜 둔 채로 DB 를 한 파일로 떠 둔다. WAL 에 남은 쓰기까지 들어간 온전한 사본이 된다.
     * @param {string} path 새로 만들 파일. 이미 있으면 실패한다
     */
    backup(path) {
      db.prepare('VACUUM INTO ?').run(path);
    },
    close() {
      db.close();
    },
  };
}

/** 부분 일치 값. % · _ 는 글자 그대로 찾는다 @param {string} query */
function likeOf(query) {
  return `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** 적용한 규칙(rules 열)의 조건: 'none', '이름', '이름 v버전' @param {string} rule @returns {{ sql: string, params: (string | number)[] }} */
function ruleClause(rule) {
  if (rule === 'none') return { sql: "rules = '[]'", params: [] };
  const [name, version] = rule.split(' v');
  return {
    sql: `EXISTS (SELECT 1 FROM json_each(rules) AS r WHERE json_extract(r.value, '$.name') = ?${version ? " AND json_extract(r.value, '$.version') = ?" : ''})`,
    params: [name, ...(version ? [Number(version)] : [])],
  };
}

/** countEvents 로 묶을 수 있는 열. day 는 넘긴 시각(사용자 시간대)의 날짜 */
export const GROUP_COLUMNS = {
  category: 'category',
  kind: 'kind',
  rejection_type: 'rejection_type',
  verdict: 'verdict',
  verdict_rejection_type: 'verdict_rejection_type',
  env: 'env',
  via: 'via',
  agent: 'agent',
  target_tag: 'target_tag',
  install_id: 'install_id',
  rule: 'rule',
  day: 'substr(occurred_at, 1, 10)',
};

/** @typedef {keyof typeof GROUP_COLUMNS} GroupBy */

/**
 * @typedef {object} EventFilter
 * @property {string} [query] 메모 · 기대 · 대상 글자 · 반려 메모 · 원인에 들어 있는 낱말
 * @property {string} [category]
 * @property {string} [kind]
 * @property {string} [env]
 * @property {string} [via]
 * @property {string} [agent]
 * @property {string} [installId]
 * @property {string} [rejectionType] 반려 유형, 'none'(처음 넘김) 또는 'any'(다시 넘김)
 * @property {string} [verdict] 이 넘김의 검수 결과. 'none' 은 아직 판정이 없는 것
 * @property {string} [verdictRejectionType] 이 넘김이 반려된 유형
 * @property {string} [cause] 'any'(원인이 붙은 넘김) 또는 'none'
 * @property {string} [rule] 적용한 규칙의 '이름' 또는 '이름 v버전'. 'none' 은 쓴 규칙이 없다고 적은 것, 'unknown' 은 검수했지만 적지 않은 것
 * @property {string} [since] 받은 시각이 이 시각 이후
 * @property {string} [until] 받은 시각이 이 시각 이전
 */

/**
 * @typedef {object} EventRow
 * @property {string} id
 * @property {string} type
 * @property {string} uid
 * @property {string} install_id
 * @property {string} occurred_at
 * @property {string} received_at
 * @property {string} memo
 * @property {string | null} expected
 * @property {string} kind
 * @property {string | null} target_text
 * @property {string | null} target_tag
 * @property {string | null} category
 * @property {string | null} rejection_type
 * @property {string | null} rejection_memo
 * @property {string | null} env
 * @property {string | null} via
 * @property {string | null} agent
 * @property {string | null} verdict
 * @property {string | null} verdict_rejection_type
 * @property {string | null} verdict_rejection_memo
 * @property {string | null} verdict_at
 * @property {string | null} cause
 * @property {string | null} rules 적용한 규칙의 JSON
 */

/**
 * @typedef {object} VerdictRow
 * @property {string} id
 * @property {string | null} handoff_id
 * @property {string} occurred_at
 * @property {string} result
 * @property {string | null} rejection_type
 * @property {string | null} rejection_memo
 * @property {string | null} cause
 * @property {string | null} rules 적용한 규칙의 JSON
 * @property {string | null} undone_at
 */

/**
 * @typedef {object} FixFilter
 * @property {string} [query] 문제 · 원인 · 수정 요약 · 반려 메모에 들어 있는 낱말
 * @property {string} [item] 'any'(항목이 있는 수정) 또는 'none'
 * @property {string} [verdict] 검수 결과. 'none' 은 판정이 없는 것
 * @property {string} [property] 바뀐 속성의 이름
 * @property {string} [rule] EventFilter 의 rule 과 같다. 'unknown' 은 규칙을 적지 않은 것
 * @property {string} [since] 받은 시각이 이 시각 이후
 * @property {string} [until] 받은 시각이 이 시각 이전
 */

/**
 * @typedef {object} FixRow
 * @property {string} id
 * @property {string | null} uid
 * @property {string | null} handoff_id
 * @property {string} fixed_at
 * @property {string} received_at
 * @property {string | null} problem
 * @property {string} cause
 * @property {string} summary
 * @property {string} changes 바뀐 값의 JSON
 * @property {number | null} files
 * @property {number | null} lines_added
 * @property {number | null} lines_removed
 * @property {string | null} rules
 * @property {string | null} agent
 * @property {string | null} verdict
 * @property {string | null} verdict_rejection_type
 * @property {string | null} verdict_rejection_memo
 * @property {string | null} verdict_at
 */

/** @typedef {ReturnType<typeof openDb>} Store */
