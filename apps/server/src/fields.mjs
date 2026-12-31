// 받는 사건의 필드 정본. 무엇을 보내고 보내지 않는지는 docs/decisions/collection.md 결정 1 이 정하고,
// 그 목록을 코드로 옮긴 곳이 이 파일이다. 필드를 바꾸면 결정 문서부터 고친다.

/** 사건 종류: 넘김, 검수 판정(승인 · 반려), 판정 되돌리기 */
export const EVENT_TYPES = ['handoff', 'verdict', 'verdict_undone'];

/** 검수 판정의 결과 */
export const VERDICT_RESULTS = ['approved', 'rejected'];

/** 항목 종류: packages/shared/src/types.ts 의 EvidenceKind 와 같다 */
export const KINDS = ['element', 'container', 'text', 'region', 'network', 'paste'];

/** 개발 · 배포 구분: 항목 md 의 env 와 같다 */
export const ENVS = ['local', 'deployed'];

/** 넘긴 방법: 프롬프트 복사와 packages/shared/src/runner.ts 의 SendTarget */
export const VIAS = ['copy', 'background', 'terminal', 'desktop'];

/** 앞선 반려 유형: apps/extension/lib/review.ts 의 REJECT_TYPES 를 영어 코드로 옮긴 값(같은 순서) */
export const REJECTION_TYPES = ['unchanged', 'changed-differently', 'broke-elsewhere', 'other'];

/** 글자 수 상한. 넘으면 그 사건을 받지 않는다(잘라 저장하면 원문이 아니게 된다) */
export const MAX_LENGTH = {
  memo: 20000,
  expected: 5000,
  targetText: 2000,
  targetTag: 64,
  category: 200,
  rejectionMemo: 5000,
  agent: 64,
  cause: 500,
};

/** 적용한 규칙의 이름. packages/shared/src/record.ts 의 RULE 과 같은 범위 */
export const RULE_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const MAX_RULE_VERSION = 9999;
/** 판정 하나에 붙일 수 있는 규칙 수 */
export const MAX_RULES = 20;

/** @typedef {{ name: string, version: number }} Rule */

/** 한 요청에 담을 수 있는 사건 수 */
export const MAX_EVENTS_PER_REQUEST = 100;

/**
 * @typedef {object} StoredVerdict
 * @property {string} id
 * @property {'verdict'} type
 * @property {string} uid
 * @property {string} installId
 * @property {string} at 판정한 시각
 * @property {string} result
 * @property {string | null} rejectionType
 * @property {string | null} rejectionMemo
 * @property {string | null} cause 에이전트가 적은 원인 요약
 * @property {Rule[] | null} rules 적용한 규칙. 빈 배열은 쓴 규칙이 없음, null 은 기록 없음
 */

/**
 * @typedef {object} StoredUndo
 * @property {string} id
 * @property {'verdict_undone'} type
 * @property {string} uid
 * @property {string} installId
 * @property {string} at 되돌린 시각
 * @property {string} verdictId 되돌린 판정의 사건 id
 */

/**
 * @typedef {object} StoredHandoff
 * @property {string} id 사건 id(넘김마다 새로 만듦)
 * @property {'handoff'} type
 * @property {string} uid 항목 md 의 uid(uuid 가 아님, 예: mxvr6cns-b3lmlx)
 * @property {string} installId
 * @property {string} at 넘긴 시각
 * @property {string} memo
 * @property {string | null} expected
 * @property {string} kind
 * @property {string | null} targetText
 * @property {string | null} targetTag
 * @property {string | null} category
 * @property {string | null} rejectionType
 * @property {string | null} rejectionMemo
 * @property {string | null} env
 * @property {string | null} via
 * @property {string | null} agent
 */

/** @typedef {StoredHandoff | StoredVerdict | StoredUndo} StoredEvent */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 항목 md 의 uid: 지금은 담은 시각(36진수)-무작위(예: mxvr6cns-b3lmlx). 형식이 바뀌어도 받게 글자 · 길이만 본다
const ITEM_UID = /^[a-z0-9][a-z0-9-]{3,63}$/;
// 시간대가 붙은 ISO 8601. Z 또는 +09:00 형식
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * 받은 값 하나를 저장할 사건으로 바꾼다. 결정 문서에 없는 필드는 버린다.
 * @param {unknown} raw
 * @returns {{ ok: true, event: StoredEvent } | { ok: false, reason: string }}
 */
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('not_object');
  const r = /** @type {Record<string, unknown>} */ (raw);

  const id = lowerUuid(r.id);
  if (!id) return fail('invalid_id');
  const uid = typeof r.uid === 'string' && ITEM_UID.test(r.uid.toLowerCase()) ? r.uid.toLowerCase() : null;
  if (!uid) return fail('invalid_uid');
  const installId = lowerUuid(r.installId);
  if (!installId) return fail('invalid_install_id');
  if (!EVENT_TYPES.includes(/** @type {string} */ (r.type))) return fail('invalid_type');
  if (typeof r.at !== 'string' || !ISO_TIME.test(r.at) || Number.isNaN(Date.parse(r.at))) return fail('invalid_at');
  const head = { id, uid, installId, at: r.at };
  if (r.type === 'verdict') return normalizeVerdict(r, head);
  if (r.type === 'verdict_undone') {
    const verdictId = lowerUuid(r.verdictId);
    return verdictId ? { ok: true, event: { ...head, type: 'verdict_undone', verdictId } } : fail('invalid_verdict_id');
  }
  if (!KINDS.includes(/** @type {string} */ (r.kind))) return fail('invalid_kind');

  const target = r.target && typeof r.target === 'object' ? /** @type {Record<string, unknown>} */ (r.target) : {};
  const rejection =
    r.previousRejection && typeof r.previousRejection === 'object'
      ? /** @type {Record<string, unknown>} */ (r.previousRejection)
      : null;

  const texts = {
    memo: r.memo,
    expected: r.expected,
    targetText: target.text,
    targetTag: target.tag,
    category: r.category,
    rejectionMemo: rejection?.memo,
    agent: r.agent,
  };
  /** @type {Record<string, string | null>} */
  const t = {};
  for (const [key, value] of Object.entries(texts)) {
    if (value === undefined || value === null || value === '') t[key] = null;
    else if (typeof value !== 'string') return fail(`invalid_${snake(key)}`);
    else if (value.length > MAX_LENGTH[/** @type {keyof typeof MAX_LENGTH} */ (key)]) return fail(`too_long_${snake(key)}`);
    else t[key] = value;
  }
  if (t.memo === null) return fail('missing_memo');

  const env = optionalCode(r.env, ENVS);
  if (env === false) return fail('invalid_env');
  const via = optionalCode(r.via, VIAS);
  if (via === false) return fail('invalid_via');
  const rejectionType = rejection ? optionalCode(rejection.type, REJECTION_TYPES) : null;
  if (rejectionType === false) return fail('invalid_rejection_type');

  return {
    ok: true,
    event: {
      ...head,
      type: 'handoff',
      memo: t.memo,
      expected: t.expected,
      kind: /** @type {string} */ (r.kind),
      targetText: t.targetText,
      targetTag: t.targetTag?.toLowerCase() ?? null,
      category: t.category,
      rejectionType,
      rejectionMemo: t.rejectionMemo,
      env,
      via,
      agent: t.agent,
    },
  };
}

/**
 * 검수 판정. 승인에 붙은 반려 이유는 버린다
 * @param {Record<string, unknown>} r
 * @param {{ id: string, uid: string, installId: string, at: string }} head
 * @returns {{ ok: true, event: StoredVerdict } | { ok: false, reason: string }}
 */
function normalizeVerdict(r, head) {
  if (typeof r.result !== 'string' || !VERDICT_RESULTS.includes(r.result)) return fail('invalid_result');
  const cause = r.cause ?? '';
  if (typeof cause !== 'string') return fail('invalid_cause');
  if (cause.length > MAX_LENGTH.cause) return fail('too_long_cause');
  const rules = normalizeRules(r.rules);
  if (rules === false) return fail('invalid_rules');
  const verdict = { ...head, type: /** @type {const} */ ('verdict'), result: r.result, cause: cause || null, rules };
  if (r.result === 'approved') return { ok: true, event: { ...verdict, rejectionType: null, rejectionMemo: null } };
  const rejection = r.rejection && typeof r.rejection === 'object' ? /** @type {Record<string, unknown>} */ (r.rejection) : {};
  const rejectionType = optionalCode(rejection.type, REJECTION_TYPES);
  if (!rejectionType) return fail('invalid_rejection_type');
  const memo = rejection.memo ?? '';
  if (typeof memo !== 'string') return fail('invalid_rejection_memo');
  if (memo.length > MAX_LENGTH.rejectionMemo) return fail('too_long_rejection_memo');
  return { ok: true, event: { ...verdict, rejectionType, rejectionMemo: memo || null } };
}

/**
 * 규칙 이름과 버전만 남긴다. 같은 규칙이 두 번 있으면 하나로 본다. 형식이 틀리면 false
 * @param {unknown} raw
 * @returns {Rule[] | null | false}
 */
function normalizeRules(raw) {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw) || raw.length > MAX_RULES) return false;
  /** @type {Map<string, Rule>} */
  const rules = new Map();
  for (const item of raw) {
    const { name, version } = /** @type {Record<string, unknown>} */ (item ?? {});
    if (typeof name !== 'string' || !RULE_NAME.test(name)) return false;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > MAX_RULE_VERSION) return false;
    rules.set(`${name} v${version}`, { name, version });
  }
  return [...rules.values()];
}

/** 수정 기록(MCP 의 record_fix)의 상한. 무엇을 받는지는 결정 문서의 결정 7 이 정한다 */
export const MAX_FIX = { problem: 1000, cause: MAX_LENGTH.cause, summary: 500, agent: MAX_LENGTH.agent, changes: 20, value: 200, count: 1_000_000 };

/** 바뀐 속성의 이름: gap, --card-gap, 글자 크기 */
const PROPERTY = /^[\p{L}-][\p{L}\p{N} -]{0,63}$/u;
/** 문장에 섞인 경로 · 주소 · 파일 이름. 확장프로그램의 causeOf(apps/extension/lib/review.ts)와 같은 기준 */
const PATH_IN_TEXT = /[\\/]|\.[A-Za-z]/;
/** 값에 섞인 경로 · 주소 · 파일 이름. 1 / 2 · 16/9 · .5rem 같은 값은 받는다 */
const PATH_IN_VALUE = /\\|:\/\/|url\(|\.[A-Za-z]|\p{L}\/\p{L}|(?:^|\s)\.{0,2}\/\p{L}/iu;

/** @typedef {{ property: string, before: string | null, after: string | null }} Change */

/**
 * @typedef {object} Fix
 * @property {string | null} uid 고친 항목. 항목 없이 고쳤으면 null
 * @property {string} at 처리한 시각
 * @property {string | null} problem 무엇이 문제였는지(항목이 없을 때)
 * @property {string} cause
 * @property {string} summary
 * @property {Change[]} changes
 * @property {number | null} files
 * @property {number | null} linesAdded
 * @property {number | null} linesRemoved
 * @property {Rule[] | null} rules 빈 배열은 쓴 규칙이 없음, null 은 기록 없음
 * @property {string | null} agent
 */

/**
 * record_fix 의 인자를 저장할 수정 기록으로 바꾼다. 틀리면 에이전트가 고쳐 다시 부르도록 이유를 문장으로 돌려준다.
 * @param {Record<string, unknown>} raw
 * @param {number} now 지금 시각(ms)
 * @returns {{ ok: true, fix: Fix } | { ok: false, reason: string }}
 */
export function normalizeFix(raw, now) {
  const uid = raw.uid ?? null;
  if (uid !== null && (typeof uid !== 'string' || !ITEM_UID.test(uid.toLowerCase()))) return fail('uid 는 항목 md 의 uid 여야 합니다. 항목 없이 고쳤으면 uid 를 빼고 problem 을 적으세요');
  const at = raw.at;
  if (typeof at !== 'string' || !ISO_TIME.test(at) || Number.isNaN(Date.parse(at))) return fail('at 은 시간대가 붙은 시각이어야 합니다(예: 2026-12-31T15:20:00+09:00)');
  if (Date.parse(at) > now + MAX_CLOCK_SKEW_MS) return fail('at 이 지금보다 늦습니다. 시간대를 확인하세요');

  /** @type {Record<'problem' | 'cause' | 'summary', string | null>} */
  const text = { problem: null, cause: null, summary: null };
  for (const key of /** @type {const} */ (['problem', 'cause', 'summary'])) {
    const v = raw[key] ?? '';
    if (typeof v !== 'string') return fail(`${key} 는 글자여야 합니다`);
    if (v.length > MAX_FIX[key]) return fail(`${key} 는 ${MAX_FIX[key]}자까지입니다`);
    if (PATH_IN_TEXT.test(v)) return fail(`${key} 에 경로 · 주소 · 파일 이름으로 보이는 글자(/ · \\ · 점 뒤의 영문)가 있습니다. 빼고 다시 적으세요`);
    text[key] = v.trim() || null;
  }
  if (!text.cause) return fail('cause 가 필요합니다');
  if (!text.summary) return fail('summary 가 필요합니다');
  if (uid === null && !text.problem) return fail('uid 가 없으면 problem 이 필요합니다');

  const changes = normalizeChanges(raw.changes);
  if (typeof changes === 'string') return fail(changes);
  /** @type {(number | null)[]} */
  const counts = [];
  for (const key of ['files', 'lines_added', 'lines_removed']) {
    const v = raw[key] ?? null;
    if (v !== null && (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_FIX.count)) return fail(`${key} 는 0 이상의 정수여야 합니다`);
    counts.push(v);
  }
  const rules = normalizeRules(raw.rules);
  if (rules === false) return fail('rules 는 [{ "name": "fit-width", "version": 2 }] 형식이어야 합니다. 버전이 없는 규칙만 썼으면 rules 를 빼세요');
  const agent = raw.agent ?? '';
  if (typeof agent !== 'string' || agent.length > MAX_FIX.agent) return fail(`agent 는 ${MAX_FIX.agent}자까지의 글자여야 합니다`);

  return {
    ok: true,
    fix: {
      uid: uid === null ? null : uid.toLowerCase(),
      at,
      problem: text.problem,
      cause: text.cause,
      summary: text.summary,
      changes,
      files: counts[0],
      linesAdded: counts[1],
      linesRemoved: counts[2],
      rules,
      agent: agent.trim() || null,
    },
  };
}

/** 에이전트의 컴퓨터와 서버의 시계가 어긋날 수 있는 폭 */
const MAX_CLOCK_SKEW_MS = 10 * 60_000;

/**
 * 바뀐 값의 전후. 틀리면 이유 문장
 * @param {unknown} raw
 * @returns {Change[] | string}
 */
function normalizeChanges(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_FIX.changes) return `changes 는 ${MAX_FIX.changes}개까지의 목록이어야 합니다`;
  /** @type {Change[]} */
  const changes = [];
  for (const item of raw) {
    const { property, before, after } = /** @type {Record<string, unknown>} */ (item ?? {});
    if (typeof property !== 'string' || !PROPERTY.test(property)) return 'changes 의 property 는 속성 이름이어야 합니다(예: gap)';
    /** @type {(string | null)[]} */
    const values = [];
    for (const v of [before ?? null, after ?? null]) {
      if (v !== null && (typeof v !== 'string' || v.length > MAX_FIX.value)) return `changes 의 before · after 는 ${MAX_FIX.value}자까지의 글자여야 합니다`;
      if (v !== null && PATH_IN_VALUE.test(v)) return 'changes 의 before · after 에 경로 · 주소 · 파일 이름이 있습니다. 빼고 다시 적으세요';
      values.push(v);
    }
    if (values[0] === null && values[1] === null) return 'changes 마다 before 나 after 가 필요합니다';
    changes.push({ property, before: values[0], after: values[1] });
  }
  return changes;
}

/** @param {string} reason */
function fail(reason) {
  return /** @type {const} */ ({ ok: false, reason });
}

/** @param {unknown} v */
function lowerUuid(v) {
  if (typeof v !== 'string') return null;
  const s = v.toLowerCase();
  return UUID.test(s) ? s : null;
}

/**
 * 비어 있으면 null, 목록에 있으면 그 값, 아니면 false
 * @param {unknown} v
 * @param {string[]} list
 */
function optionalCode(v, list) {
  if (v === undefined || v === null || v === '') return null;
  return typeof v === 'string' && list.includes(v) ? v : false;
}

/** @param {string} key */
function snake(key) {
  return key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}
