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
