// 받는 사건의 필드 정본. 무엇을 보내고 보내지 않는지는 docs/decisions/collection.md 결정 1 이 정하고,
// 그 목록을 코드로 옮긴 곳이 이 파일이다. 필드를 바꾸면 결정 문서부터 고친다.

/** 사건 종류. 3단계(#33)에서 처리 · 승인 · 반려를 더한다 */
export const EVENT_TYPES = ['handoff'];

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
};

/** 한 요청에 담을 수 있는 사건 수 */
export const MAX_EVENTS_PER_REQUEST = 100;

/**
 * @typedef {object} StoredEvent
 * @property {string} id 사건 id(넘김마다 새로 만듦)
 * @property {string} type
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
      id,
      type: /** @type {string} */ (r.type),
      uid,
      installId,
      at: r.at,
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
