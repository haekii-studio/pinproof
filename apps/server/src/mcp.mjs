// 에이전트가 쌓인 넘김 사건을 읽고, 고친 내용을 남기는 MCP(Model Context Protocol). 쓰는 도구는 record_fix 하나이고, 더하기만 할 뿐 고치거나 지우지 못한다.
// 전송은 Streamable HTTP 의 상태 없는 형태: POST /mcp 로 JSON-RPC 메시지 하나를 받아 JSON 하나로 답한다.
// SSE 스트림 · 세션 · 서버가 먼저 보내는 요청은 쓰지 않는다. 도구 목록과 연결 방법은 docs/architecture/server.md 에 있다.

import { GROUP_COLUMNS } from './db.mjs';
import { KINDS, ENVS, VIAS, REJECTION_TYPES, RULE_NAME, VERDICT_RESULTS, MAX_FIX, MAX_RULES, MAX_RULE_VERSION, normalizeFix } from './fields.mjs';

/** 지원하는 MCP 버전. 클라이언트가 이 가운데 하나를 요청하면 그대로, 아니면 첫 값으로 답한다 */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

/** 한 번에 돌려주는 사건 수 상한 */
export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 20;

const ISO_TIME = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

/** 목록 · 세기 도구가 함께 쓰는 거르기 조건 */
const FILTER_PROPERTIES = {
  query: { type: 'string', description: '메모 · 기대 · 담은 대상의 글자 · 반려 메모(앞선 것과 이번 것) · 원인에 들어 있는 낱말(부분 일치)' },
  category: { type: 'string', description: '카테고리 이름(정확히 일치)' },
  kind: { type: 'string', enum: KINDS, description: '항목 종류' },
  rejection_type: {
    type: 'string',
    enum: ['none', 'any', ...REJECTION_TYPES],
    description: "앞선 반려 유형. 'none' 은 처음 넘긴 사건, 'any' 는 반려 뒤 다시 넘긴 사건",
  },
  verdict: {
    type: 'string',
    enum: ['none', ...VERDICT_RESULTS],
    description: "이 넘김을 사람이 검수한 결과: approved(승인) · rejected(반려). 'none' 은 아직 판정이 없거나 서버로 오지 않은 것",
  },
  verdict_rejection_type: { type: 'string', enum: REJECTION_TYPES, description: '이 넘김이 반려된 유형. rejection_type(앞선 반려)과 다르다' },
  cause: { type: 'string', enum: ['any', 'none'], description: "원인이 붙은 넘김만(any) 또는 없는 넘김만(none)" },
  rule: {
    type: 'string',
    description: "고칠 때 적용한 규칙. 'fit-width' 처럼 이름만 쓰면 모든 버전, 'fit-width v2' 는 그 버전만. 'none' 은 쓴 규칙이 없다고 기록한 것, 'unknown' 은 검수했지만 기록이 없는 것",
  },
  env: { type: 'string', enum: ENVS, description: '개발(local) · 배포(deployed) 화면' },
  via: { type: 'string', enum: VIAS, description: '넘긴 방법: copy(프롬프트 복사) · background · terminal · desktop' },
  agent: { type: 'string', description: '에이전트 이름' },
  install_id: { type: 'string', description: '설치 id. 한 사람(브라우저)의 사건만 볼 때' },
  since: { type: 'string', description: '서버가 받은 시각이 이 시각 이후(ISO 8601, 예: 2026-12-01)' },
  until: { type: 'string', description: '서버가 받은 시각이 이 시각 이전(ISO 8601)' },
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const TOOLS = [
  {
    name: 'list_handoffs',
    title: '넘김 사건 목록',
    description:
      '사용자가 에이전트에 넘긴(프롬프트 복사 · 보내기) 항목의 원문을 새것부터 돌려준다. 메모는 무엇을 어떻게 고쳐 달라고 했는지, expected 는 기대한 결과, previousRejection 은 앞선 수정이 반려된 이유, verdict 는 이 넘김을 고친 결과를 사람이 승인 · 반려한 판정이다(없으면 null). fixes 는 이 넘김을 받아 고친 내용이다(남기지 않았으면 빈 배열). verdict.cause 는 고친 에이전트가 적은 원인 한 문장으로, 승인된 것만 맞는 원인으로 본다. verdict.rules 는 고칠 때 적용한 규칙과 버전이다(빈 배열은 쓴 규칙이 없음, null 은 기록 없음). 조건 없이 부르면 최근 사건이다.',
    inputSchema: {
      type: 'object',
      properties: {
        ...FILTER_PROPERTIES,
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: `돌려줄 수(기본 ${DEFAULT_LIMIT})` },
        offset: { type: 'integer', minimum: 0, description: '건너뛸 수(다음 쪽을 볼 때)' },
      },
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: 'get_item',
    title: '항목 하나의 이력',
    description: '항목 uid 하나로 넘긴 사건을 모두 시간 순서로 돌려준다. 반려 뒤 다시 넘긴 경우 메모와 반려 이유가 어떻게 바뀌었는지 볼 수 있다. verdicts 는 이 항목의 검수 판정 전부로, 되돌린 판정(undoneAt)과 넘김이 서버에 없는 판정(handoffId 가 null)도 들어 있다. fixes 는 이 항목을 고친 내용 전부다.',
    inputSchema: {
      type: 'object',
      properties: { uid: { type: 'string', description: '항목 uid(list_handoffs 결과의 uid)' } },
      required: ['uid'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: 'count_handoffs',
    title: '넘김 사건 세기',
    description:
      '넘김 사건을 열 하나로 묶어 많은 것부터 센다. count 는 사건 수, items 는 서로 다른 항목 수다. 어떤 카테고리 · 종류 · 반려 유형이 많은지, 날짜별로 얼마나 쌓였는지, group_by 를 verdict 로 하거나 verdict 로 걸러 어떤 넘김이 자주 반려되는지 볼 때 쓴다. group_by 를 rule 로 하면 규칙의 버전마다 세며, 한 넘김에 규칙이 여럿이면 규칙마다 센다. 기록이 없거나 쓴 규칙이 없는 넘김은 나오지 않는다. 버전별 승인 · 반려는 verdict 로 걸러 견준다. 반려 비율은 판정이 없는 넘김(none)을 빼고 계산한다. 거르기 조건은 list_handoffs 와 같다.',
    inputSchema: {
      type: 'object',
      properties: {
        group_by: { type: 'string', enum: Object.keys(GROUP_COLUMNS), description: '묶을 열. day 는 넘긴 날짜' },
        ...FILTER_PROPERTIES,
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: `돌려줄 묶음 수(기본 ${DEFAULT_LIMIT})` },
      },
      required: ['group_by'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: 'record_fix',
    title: '고친 내용 남기기',
    description:
      '화면의 UI 문제를 고친 직후에 한 번 부른다. 무엇이 원인이었고 어떻게 고쳤는지를 사용자의 서버에 남겨, 같은 실수를 막는 규칙의 근거로 쓴다. PINProof 항목을 처리했으면 uid 를, 항목 없이 대화로 고쳤으면 problem 을 넣는다. 코드 · 파일 경로 · 브랜치 · 주소 · 프로젝트나 회사 이름 · 컴포넌트 이름은 적지 않는다. 다시 고쳤으면 새 at 으로 다시 부른다. duplicate 가 true 면 이미 남긴 수정이라 새로 넣지 않은 것이다. 승인 · 반려는 사람이 하므로 여기 적지 않는다.',
    inputSchema: {
      type: 'object',
      properties: {
        uid: { type: 'string', description: '고친 항목의 uid(항목 md 의 frontmatter). 항목 없이 고쳤으면 뺀다' },
        at: { type: 'string', description: '처리한 시각. 시간대를 붙인다(예: 2026-12-31T15:20:00+09:00). 항목이면 처리 기록 제목에 적은 시각과 같게 한다' },
        problem: { type: 'string', maxLength: MAX_FIX.problem, description: '무엇이 문제였는지 한두 문장. uid 가 없으면 꼭 적는다' },
        cause: { type: 'string', maxLength: MAX_FIX.cause, description: '원인 한 문장. 무엇을 빠뜨렸거나 잘못했는지(예: 카드 폭을 고정값으로 둠)' },
        summary: { type: 'string', maxLength: MAX_FIX.summary, description: '어떻게 고쳤는지 한 문장(예: 고정 폭을 없애고 내용에 맞춰 늘어나게 함)' },
        changes: {
          type: 'array',
          maxItems: MAX_FIX.changes,
          description: '바뀐 값의 전후. 새로 넣은 값은 before 를, 지운 값은 after 를 뺀다',
          items: {
            type: 'object',
            properties: {
              property: { type: 'string', description: '속성 이름(예: gap)' },
              before: { type: 'string', maxLength: MAX_FIX.value },
              after: { type: 'string', maxLength: MAX_FIX.value },
            },
            required: ['property'],
          },
        },
        files: { type: 'integer', minimum: 0, description: '바꾼 파일 수' },
        lines_added: { type: 'integer', minimum: 0, description: '더한 줄 수' },
        lines_removed: { type: 'integer', minimum: 0, description: '지운 줄 수' },
        rules: {
          type: 'array',
          maxItems: MAX_RULES,
          description: '읽고 따른 규칙(스킬) 가운데 버전 표시가 있는 것. 쓴 규칙이 없으면 빈 목록, 버전 없는 규칙만 썼으면 이 인자를 뺀다',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, version: { type: 'integer', minimum: 1, maximum: MAX_RULE_VERSION } },
            required: ['name', 'version'],
          },
        },
        agent: { type: 'string', maxLength: MAX_FIX.agent, description: '에이전트 이름(예: claude)' },
      },
      required: ['at', 'cause', 'summary'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'list_fixes',
    title: '고친 내용 목록',
    description:
      '에이전트가 record_fix 로 남긴 수정을 새것부터 돌려준다. 항목 없이 고친 것(uid 가 null)도 있다. verdict 는 그 수정을 사람이 검수한 결과이고, rejected 면 그렇게 고치면 안 된다는 뜻이다. counts 는 같은 조건의 수정을 approved · rejected · unreviewed(항목은 있고 아직 검수 전) · without_item(항목이 없어 판정이 없음)으로 나눈 수다. 원인 · 요약 · 바뀐 값은 에이전트가 적은 것이라 승인된 것만 맞는 수정으로 본다.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '문제 · 원인 · 수정 요약 · 반려 메모에 들어 있는 낱말(부분 일치)' },
        item: { type: 'string', enum: ['any', 'none'], description: '항목이 있는 수정만(any) 또는 항목 없이 고친 것만(none)' },
        verdict: { type: 'string', enum: ['none', ...VERDICT_RESULTS], description: "검수 결과. 'none' 은 판정이 없는 것" },
        property: { type: 'string', description: '바뀐 속성의 이름(정확히 일치, 예: gap)' },
        rule: { type: 'string', description: "적용한 규칙. '이름' 또는 '이름 v버전'. 'none' 은 쓴 규칙이 없다고 적은 것, 'unknown' 은 적지 않은 것" },
        since: FILTER_PROPERTIES.since,
        until: FILTER_PROPERTIES.until,
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: `돌려줄 수(기본 ${DEFAULT_LIMIT})` },
        offset: { type: 'integer', minimum: 0, description: '건너뛸 수(다음 쪽을 볼 때)' },
      },
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
];

/**
 * @param {{ store: import('./db.mjs').Store, version: string, name: string, now?: () => number }} options
 */
export function createMcp({ store, version, name, now = Date.now }) {
  /**
   * JSON-RPC 메시지 하나를 처리한다. 알림(id 없음)이면 null 을 돌려준다.
   * @param {unknown} message
   * @returns {object | null}
   */
  function handle(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      return rpcError(null, -32600, 'Invalid Request');
    }
    const m = /** @type {{ jsonrpc?: unknown, id?: unknown, method?: unknown, params?: unknown }} */ (message);
    const isRequest = 'id' in m && (typeof m.id === 'string' || typeof m.id === 'number');
    if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
      // 클라이언트가 보낸 응답(result · error)은 받을 일이 없으므로 무시한다
      if (!('method' in m) && ('result' in m || 'error' in m)) return null;
      return rpcError(isRequest ? /** @type {string | number} */ (m.id) : null, -32600, 'Invalid Request');
    }
    if (!isRequest) return null; // notifications/initialized 같은 알림
    const id = /** @type {string | number} */ (m.id);
    const params = m.params && typeof m.params === 'object' ? /** @type {Record<string, unknown>} */ (m.params) : {};

    switch (m.method) {
      case 'initialize': {
        const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        return rpcResult(id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name, version },
          instructions:
            '사용자들이 화면 버그 · UI 디테일을 AI 에이전트에 고쳐 달라고 넘긴 원문과, 에이전트가 고친 내용의 기록이다. 화면의 UI 문제를 고쳤으면 record_fix 로 남긴다. 읽을 때는 count_handoffs 로 전체 모양을 보고, list_handoffs 로 원문을 읽고, get_item 으로 한 항목의 반려 · 재처리 이력을, list_fixes 로 어떻게 고쳤는지 본다. verdict 가 사람이 검수한 결과다.',
        });
      }
      case 'ping':
        return rpcResult(id, {});
      case 'tools/list':
        return rpcResult(id, { tools: TOOLS });
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === params.name);
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(params.name)}`);
        const args = params.arguments && typeof params.arguments === 'object' ? /** @type {Record<string, unknown>} */ (params.arguments) : {};
        try {
          return rpcResult(id, toolResult(callTool(tool.name, args)));
        } catch (err) {
          if (err instanceof ArgumentError) return rpcResult(id, { content: [{ type: 'text', text: err.message }], isError: true });
          throw err;
        }
      }
      default:
        return rpcError(id, -32601, `Method not found: ${m.method}`);
    }
  }

  /** @param {string} toolName @param {Record<string, unknown>} args */
  function callTool(toolName, args) {
    const tool = /** @type {(typeof TOOLS)[number]} */ (TOOLS.find((t) => t.name === toolName));
    const allowed = Object.keys(tool.inputSchema.properties);
    for (const key of Object.keys(args)) if (!allowed.includes(key)) throw new ArgumentError(`모르는 인자: ${key}`);

    if (toolName === 'record_fix') {
      const at = now();
      const r = normalizeFix(args, at);
      if (!r.ok) throw new ArgumentError(r.reason);
      return store.recordFix(r.fix, new Date(at).toISOString());
    }
    if (toolName === 'get_item') {
      const uid = string(args, 'uid');
      if (!uid) throw new ArgumentError('uid 가 필요합니다');
      const events = store.itemEvents(uid).map(toEvent);
      return { uid: uid.toLowerCase(), events, fixes: store.itemFixes(uid).map(toFix), verdicts: store.itemVerdicts(uid).map(toVerdict) };
    }
    if (toolName === 'list_fixes') {
      const { query, verdict, rule, since, until } = readFilter(args);
      const item = string(args, 'item');
      if (item && !['any', 'none'].includes(item)) throw new ArgumentError('item 은 any, none 가운데 하나여야 합니다');
      const offset = integer(args, 'offset', 0, 0, Number.MAX_SAFE_INTEGER);
      const limit = integer(args, 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT);
      const { counts, fixes } = store.listFixes({ query, verdict, rule, since, until, item, property: string(args, 'property'), limit, offset });
      return { counts, offset, fixes: fixes.map(toFix) };
    }

    const filter = readFilter(args);
    const limit = integer(args, 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT);
    if (toolName === 'list_handoffs') {
      const offset = integer(args, 'offset', 0, 0, Number.MAX_SAFE_INTEGER);
      const { total, events } = store.listEvents({ ...filter, limit, offset });
      const fixesOf = (/** @type {import('./db.mjs').EventRow} */ r) => store.itemFixes(r.uid).filter((f) => f.handoff_id === r.id).map(toFix);
      return { total, offset, events: events.map((r) => ({ ...toEvent(r), fixes: fixesOf(r) })) };
    }
    const groupBy = string(args, 'group_by');
    if (!groupBy || !(groupBy in GROUP_COLUMNS)) throw new ArgumentError(`group_by 는 ${Object.keys(GROUP_COLUMNS).join(', ')} 가운데 하나여야 합니다`);
    return { group_by: groupBy, groups: store.countEvents(/** @type {import('./db.mjs').GroupBy} */ (groupBy), { ...filter, limit }) };
  }

  return { handle };
}

/** @param {Record<string, unknown>} args @returns {import('./db.mjs').EventFilter} */
function readFilter(args) {
  const enumOf = (/** @type {string} */ key, /** @type {string[]} */ list) => {
    const v = string(args, key);
    if (v && !list.includes(v)) throw new ArgumentError(`${key} 는 ${list.join(', ')} 가운데 하나여야 합니다`);
    return v;
  };
  const time = (/** @type {string} */ key) => {
    const v = string(args, key);
    if (v && (!ISO_TIME.test(v) || Number.isNaN(Date.parse(v)))) throw new ArgumentError(`${key} 는 ISO 8601 시각이어야 합니다`);
    return v ? new Date(v).toISOString() : undefined;
  };
  return {
    query: string(args, 'query'),
    category: string(args, 'category'),
    kind: enumOf('kind', KINDS),
    env: enumOf('env', ENVS),
    via: enumOf('via', VIAS),
    agent: string(args, 'agent'),
    installId: string(args, 'install_id')?.toLowerCase(),
    rejectionType: enumOf('rejection_type', ['none', 'any', ...REJECTION_TYPES]),
    verdict: enumOf('verdict', ['none', ...VERDICT_RESULTS]),
    verdictRejectionType: enumOf('verdict_rejection_type', REJECTION_TYPES),
    cause: enumOf('cause', ['any', 'none']),
    rule: ruleOf(string(args, 'rule')),
    since: time('since'),
    until: time('until'),
  };
}

/** DB 한 줄을 에이전트가 읽기 좋은 모양으로 @param {import('./db.mjs').EventRow} r */
export function toEvent(r) {
  return {
    id: r.id,
    type: r.type,
    uid: r.uid,
    installId: r.install_id,
    at: r.occurred_at,
    receivedAt: r.received_at,
    kind: r.kind,
    category: r.category,
    memo: r.memo,
    expected: r.expected,
    target: r.target_text || r.target_tag ? { text: r.target_text, tag: r.target_tag } : null,
    previousRejection: r.rejection_type || r.rejection_memo ? { type: r.rejection_type, memo: r.rejection_memo } : null,
    env: r.env,
    via: r.via,
    agent: r.agent,
    verdict: r.verdict
      ? { result: r.verdict, at: r.verdict_at, rejection: r.verdict_rejection_type ? { type: r.verdict_rejection_type, memo: r.verdict_rejection_memo } : null, cause: r.cause, rules: parseRules(r.rules) }
      : null,
  };
}

/** @param {import('./db.mjs').VerdictRow} r */
function toVerdict(r) {
  return {
    id: r.id,
    handoffId: r.handoff_id,
    result: r.result,
    at: r.occurred_at,
    rejection: r.rejection_type ? { type: r.rejection_type, memo: r.rejection_memo } : null,
    cause: r.cause,
    rules: parseRules(r.rules),
    undoneAt: r.undone_at,
  };
}

/** @param {import('./db.mjs').FixRow} r */
function toFix(r) {
  return {
    id: r.id,
    uid: r.uid,
    handoffId: r.handoff_id,
    at: r.fixed_at,
    problem: r.problem,
    cause: r.cause,
    summary: r.summary,
    changes: JSON.parse(r.changes),
    size: { files: r.files, linesAdded: r.lines_added, linesRemoved: r.lines_removed },
    rules: parseRules(r.rules),
    agent: r.agent,
    verdict: r.verdict
      ? { result: r.verdict, at: r.verdict_at, rejection: r.verdict_rejection_type ? { type: r.verdict_rejection_type, memo: r.verdict_rejection_memo } : null }
      : null,
  };
}

/** @param {string | null} json @returns {import('./fields.mjs').Rule[] | null} */
function parseRules(json) {
  return json === null ? null : JSON.parse(json);
}

/** 규칙 조건: 이름, '이름 v버전', none, unknown @param {string | undefined} v */
function ruleOf(v) {
  if (v === undefined) return undefined;
  const [name, version, ...rest] = v.split(' v');
  if (rest.length || !RULE_NAME.test(name) || (version !== undefined && !/^[1-9]\d{0,3}$/.test(version))) throw new ArgumentError("rule 은 '이름' 또는 '이름 v버전' 이어야 합니다");
  return v;
}

/** @param {object} data */
function toolResult(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data };
}

class ArgumentError extends Error {}

/** @param {Record<string, unknown>} args @param {string} key */
function string(args, key) {
  const v = args[key];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') throw new ArgumentError(`${key} 는 글자여야 합니다`);
  return v;
}

/** @param {Record<string, unknown>} args @param {string} key @param {number} fallback @param {number} min @param {number} max */
function integer(args, key, fallback, min, max) {
  const v = args[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new ArgumentError(`${key} 는 ${min}~${max} 의 정수여야 합니다`);
  return v;
}

/** @param {string | number} id @param {object} result */
function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

/** @param {string | number | null} id @param {number} code @param {string} message */
function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}
