import {
  envOf,
  findResultHeading,
  frontmatter,
  itemAfterAssetPath,
  parseItemSummary,
  unquote,
} from './markdown';
import type { Evidence, EvidenceKind } from './types';

/** 항목 md 의 형식 버전(frontmatter `schema_version`). 적혀 있지 않으면 1 */
export const ITEM_SCHEMA_VERSION = 2;

// ---------- 담은 대상(frontmatter 의 target) ----------

const TARGET_KEYS = [
  'selector', 'tag', 'label', 'text', 'component', 'quote', 'rect', 'children', 'regionTexts', 'table', 'style', 'pastedText', 'requests',
] as const satisfies readonly (keyof Evidence)[];

/** 증거 종류마다 모양이 다른 값. 이름은 Evidence 와 같다. 긴 html 과 응답 본문은 md 본문에만 둔다 */
export type ItemTarget = Pick<Evidence, Exclude<(typeof TARGET_KEYS)[number], 'requests'>> & {
  requests?: Omit<NonNullable<Evidence['requests']>[number], 'bodyPreview'>[];
};

export function itemTargetOf(e: Evidence): ItemTarget {
  const picked = Object.fromEntries(TARGET_KEYS.filter((key) => e[key] !== undefined).map((key) => [key, e[key]])) as ItemTarget;
  if (e.requests) picked.requests = e.requests.map(({ bodyPreview: _, ...rest }) => rest);
  return picked;
}

// ---------- 처리 기록 ----------

export type ItemEventType = 'processed' | 'reprocessed' | 'rejected' | 'approved' | 'restored';

/** 처리 기록의 `###` 한 덩어리 */
export interface ItemEvent {
  type: ItemEventType;
  /** 파일에 적힌 시각. v1 에는 시간대가 없다 */
  at: string;
  cause?: string;
  summary?: string;
  verify?: string;
  /** 고친 코드가 있는 곳: 브랜치 · 커밋 · 작업 폴더 */
  place?: string;
  files: string[];
  rejectType?: string;
  rejectNote?: string;
  /** 덩어리의 원문 */
  body: string;
}

const EVENT_NAME: Record<string, ItemEventType> = {
  처리: 'processed',
  재처리: 'reprocessed',
  반려: 'rejected',
  승인: 'approved',
  되돌림: 'restored',
};

type EventText = 'cause' | 'summary' | 'verify' | 'place' | 'files' | 'rejectType' | 'rejectNote';
const EVENT_FIELD: Record<string, EventText> = {
  원인: 'cause',
  요약: 'summary',
  '확인 방법': 'verify',
  '화면에서 확인할 방법': 'verify',
  '수정 위치': 'place',
  '수정한 파일': 'files',
  '반려 유형': 'rejectType',
  '반려 메모': 'rejectNote',
};

const STAMP = String.raw`\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?`;
const HEAD_V2 = new RegExp(String.raw`^### (${STAMP}) · (처리|재처리|반려|승인|되돌림)\s*$`);
/** v1: `### 2026-10-20 15:20` · `### 2026-10-20 15:20 (재처리)` */
const HEAD_PROCESSED = new RegExp(String.raw`^### (${STAMP})( \(재처리\))?\s*$`);
/** v1: `### 반려 2026-10-20T15:20` */
const HEAD_REJECTED = new RegExp(String.raw`^### 반려 (${STAMP})\s*$`);

function eventHead(line: string): Pick<ItemEvent, 'type' | 'at'> | null {
  const stamp = (value: string) => value.replace(' ', 'T');
  const v2 = line.match(HEAD_V2);
  if (v2) return { type: EVENT_NAME[v2[2]], at: stamp(v2[1]) };
  const processed = line.match(HEAD_PROCESSED);
  if (processed) return { type: processed[2] ? 'reprocessed' : 'processed', at: stamp(processed[1]) };
  const rejected = line.match(HEAD_REJECTED);
  return rejected ? { type: 'rejected', at: stamp(rejected[1]) } : null;
}

function fileList(value: string): string[] {
  const quoted = [...value.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const list = quoted.length ? quoted : value.split(/[,\n]/).map((s) => s.trim().replace(/^- /, ''));
  return [...new Set(list.map((s) => s.trim().replace(/:\d+(?:-\d+)?$/, '')).filter((s) => s && s !== '없음'))];
}

/**
 * `## 처리 기록` 을 고정된 제목 줄과 글머리로만 읽는다. 짐작해서 찾지 않으므로,
 * 형식에 맞지 않는 제목의 덩어리는 빠지고 md 본문에만 남는다
 */
export function parseItemEvents(text: string): ItemEvent[] {
  const at = findResultHeading(text);
  if (at === -1) return [];
  const blocks: string[][] = [];
  let ticks = '';
  for (const line of text.slice(at).split(/\r?\n/).slice(1)) {
    // 코드 블록 안의 ### 는 제목이 아니다
    const mark = line.match(/^\s*(`{3,})/)?.[1];
    if (mark && !ticks) ticks = mark;
    else if (mark && mark.length >= ticks.length) ticks = '';
    if (!ticks && line.startsWith('### ')) blocks.push([line]);
    else blocks.at(-1)?.push(line);
  }

  const events: ItemEvent[] = [];
  for (const lines of blocks) {
    const head = eventHead(lines[0]);
    if (!head) continue;
    const found: Partial<Record<EventText, string>> = {};
    let current: EventText | undefined;
    for (const line of lines.slice(1)) {
      const bullet = line.match(/^- ([^:]+):\s*(.*)$/);
      const field = bullet ? EVENT_FIELD[bullet[1].trim()] : undefined;
      if (bullet && field) {
        current = field;
        found[field] = bullet[2].trim();
      } else if (line.startsWith('- ')) {
        current = undefined;
      } else if (current && /^\s+\S/.test(line)) {
        found[current] = `${found[current]}\n${line.trim()}`.trim();
      }
    }
    const { files, ...rest } = found;
    events.push({ ...head, ...rest, files: files ? fileList(files) : [], body: lines.join('\n').trim() });
  }
  return events;
}

// ---------- md → DB 행 ----------

/**
 * 항목 md 를 옮겨 담는 표. SQLite 로 시작해 Postgres 로 그대로 옮길 수 있게 TEXT · INTEGER 만 쓴다.
 * 사용자의 원본은 계속 md 이고, 이 표는 내보내기와 서버가 쓴다
 */
export const ITEM_TABLES_SQL = `
CREATE TABLE items (
  uid TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  no INTEGER NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'done', 'archived')),
  kind TEXT CHECK (kind IN ('element', 'container', 'text', 'region', 'network', 'paste')),
  note TEXT NOT NULL,
  app TEXT,
  env TEXT CHECK (env IN ('local', 'deployed')),
  url TEXT,
  page TEXT,
  page_title TEXT,
  viewport_width INTEGER,
  created_at TEXT,
  updated_at TEXT,
  sent_at TEXT,
  done_at TEXT,
  reviewed_at TEXT,
  archived_at TEXT,
  issue_key TEXT,
  issue_reason TEXT,
  symptom_type TEXT,
  target TEXT CHECK (json_valid(target)),
  body_md TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  UNIQUE (project_id, no)
) STRICT;
CREATE TABLE item_assets (
  item_uid TEXT NOT NULL REFERENCES items (uid) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('before', 'after', 'paste')),
  path TEXT NOT NULL,
  PRIMARY KEY (item_uid, role)
) STRICT;
CREATE TABLE item_events (
  item_uid TEXT NOT NULL REFERENCES items (uid) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('processed', 'reprocessed', 'rejected', 'approved', 'restored')),
  actor TEXT NOT NULL CHECK (actor IN ('agent', 'user')),
  at TEXT NOT NULL,
  cause TEXT,
  summary TEXT,
  verify TEXT,
  place TEXT,
  files TEXT NOT NULL CHECK (json_valid(files)),
  cause_type TEXT,
  reject_type TEXT,
  reject_note TEXT,
  body_md TEXT NOT NULL,
  PRIMARY KEY (item_uid, seq)
) STRICT;
`;

export interface ItemRow {
  uid: string;
  project_id: string;
  no: number;
  category: string;
  status: 'pending' | 'done' | 'archived';
  kind: EvidenceKind | null;
  note: string;
  app: string | null;
  env: 'local' | 'deployed' | null;
  url: string | null;
  page: string | null;
  page_title: string | null;
  viewport_width: number | null;
  created_at: string | null;
  updated_at: string | null;
  sent_at: string | null;
  done_at: string | null;
  reviewed_at: string | null;
  archived_at: string | null;
  issue_key: string | null;
  issue_reason: string | null;
  symptom_type: string | null;
  /** ItemTarget 의 JSON */
  target: string | null;
  body_md: string;
  schema_version: number;
}

export interface ItemAssetRow {
  item_uid: string;
  role: 'before' | 'after' | 'paste';
  /** `.pinproof/` 기준 */
  path: string;
}

export interface ItemEventRow {
  item_uid: string;
  seq: number;
  type: ItemEventType;
  actor: 'agent' | 'user';
  at: string;
  cause: string | null;
  summary: string | null;
  verify: string | null;
  place: string | null;
  /** 파일 경로의 JSON 배열 */
  files: string;
  cause_type: string | null;
  reject_type: string | null;
  reject_note: string | null;
  body_md: string;
}

export interface ItemRows {
  item: ItemRow;
  assets: ItemAssetRow[];
  events: ItemEventRow[];
}

/** 본문의 `- 이름: 값` 한 줄. 확장프로그램이 쓴 고정 형식이라 v1 의 빈 칸을 채우는 데만 쓴다 */
function bodyLine(body: string, name: string): string | undefined {
  return body.match(new RegExp(`^- ${name}: (.+)$`, 'm'))?.[1].trim();
}

const uncode = (value: string | undefined) => value?.replace(/^(`+) ?(.*?) ?\1$/, '$2');

/** v1 은 대상이 본문에만 있다. 원래 값으로 되돌릴 수 있는 것만 뽑고 나머지는 body_md 에 둔다 */
function targetFromBody(body: string): ItemTarget | null {
  const selector = uncode(bodyLine(body, 'selector'));
  const tag = uncode(bodyLine(body, '참조'))?.match(/^<([^>\s]+)>/)?.[1];
  const text = bodyLine(body, '텍스트')?.match(/^"(.*)"$/)?.[1];
  const target = { ...(selector && { selector }), ...(tag && { tag }), ...(text && { text }) };
  return Object.keys(target).length ? target : null;
}

function targetJson(value: string | undefined): ItemTarget | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ItemTarget) : null;
  } catch {
    return null;
  }
}

/**
 * 항목 md 하나를 DB 행으로 바꾼다. v1 도 읽고, 알 수 없는 값은 짐작하지 않고 비운다. 항목 md 가 아니면 null
 * @param where archived 는 파일이 보관함에 있는지. 파일에 적힌 값과 어긋나면 위치가 맞다
 */
export function toItemRows(
  text: string,
  fileName: string,
  where: { archived: boolean; projectId: string; hasAfter?: boolean },
): ItemRows | null {
  const summary = parseItemSummary(text, fileName, where.archived);
  const f = frontmatter(text);
  if (!summary || !f) return null;
  const { archived, projectId } = where;
  const value = (key: string) => unquote(f[key]) || null;
  const version = Number(f.schema_version) || 1;

  const content = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
  const result = findResultHeading(content);
  const body = result === -1 ? content : content.slice(0, result);
  const target = targetJson(f.target) ?? targetFromBody(body);
  const width = Number(f.viewport_width ?? bodyLine(body, '화면 폭')?.replace(/px$/, ''));

  // uid 가 없던 때의 항목도 다시 옮길 때 같은 행이 되게 한다
  const uid = value('uid') ?? `${projectId}:${summary.id}`;
  const dir = archived ? 'items/archive/' : 'items/';
  const image = body.match(/^- (스크린샷|이미지): !\[[^\]]*\]\(([^)]+)\)$/m);
  const assets: ItemAssetRow[] = [];
  if (image) assets.push({ item_uid: uid, role: image[1] === '이미지' ? 'paste' : 'before', path: dir + image[2] });
  if (where.hasAfter) assets.push({ item_uid: uid, role: 'after', path: dir + itemAfterAssetPath(summary.id) });

  return {
    item: {
      uid,
      project_id: projectId,
      no: summary.id,
      category: summary.category,
      status: archived ? 'archived' : summary.status === '완료' ? 'done' : 'pending',
      kind: summary.kind ?? null,
      note: summary.note,
      app: summary.app ?? null,
      env: f.env === 'local' || f.env === 'deployed' ? f.env : summary.app ? envOf(summary.app) : null,
      url: value('url') ?? bodyLine(body, 'URL') ?? null,
      page: summary.page ?? null,
      page_title: value('page_title') ?? bodyLine(body, '페이지 제목') ?? null,
      viewport_width: Number.isInteger(width) && width > 0 ? width : null,
      created_at: summary.created || null,
      updated_at: value('updated'),
      sent_at: summary.sent ?? null,
      done_at: value('done'),
      reviewed_at: summary.reviewed ?? null,
      archived_at: archived ? value('archived') : null,
      issue_key: value('issue'),
      issue_reason: value('issue_reason'),
      symptom_type: value('symptom_type'),
      target: target && JSON.stringify(target),
      body_md: content,
      schema_version: version,
    },
    assets,
    events: parseItemEvents(content).map((e, i) => ({
      item_uid: uid,
      seq: i + 1,
      type: e.type,
      actor: e.type === 'processed' || e.type === 'reprocessed' ? 'agent' : 'user',
      at: e.at,
      cause: e.cause || null,
      summary: e.summary || null,
      verify: e.verify || null,
      place: e.place || null,
      files: JSON.stringify(e.files),
      cause_type: null,
      reject_type: e.rejectType || null,
      reject_note: e.rejectNote || null,
      body_md: e.body,
    })),
  };
}
