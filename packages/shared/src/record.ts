import { findResultHeading } from './markdown';

/** 반려하면 처리 기록 끝에 붙는 제목. 뒤에 시각이 온다 */
export const REJECT_HEADING = '### 반려';

/** 처리할 때 읽고 따른 규칙. 규칙 파일에 버전 표시가 없으면 version 이 없다 */
export interface AppliedRule {
  name: string;
  version?: number;
}

/** 처리 한 번: 넘긴 항목을 고친 기록과 그 검수 결과. 반려될 때마다 하나씩 끝난다 */
export interface RecordRound {
  /** 처리한 시각(처리 기록 제목에 적힌 그대로) */
  at?: string;
  /** 적용한 규칙. 빈 배열은 "없음" 이라고 적은 것, undefined 는 적지 않은 것 */
  rules?: AppliedRule[];
  /** 아직 검수하지 않았으면 없다 */
  verdict?: 'approved' | 'rejected';
}

/** 처리 기록(## 처리 기록 아래)의 줄들 */
export function recordLines(text: string): string[] {
  const at = findResultHeading(text);
  if (at === -1) return [];
  return text
    .slice(at)
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** `- <이름>: 값` 줄의 마지막 값. 줄이 없으면 undefined */
export function lastValueOf(lines: string[], name: string): string | undefined {
  const head = `- ${name}:`;
  return lines
    .filter((line) => line.startsWith(head))
    .at(-1)
    ?.slice(head.length)
    .trim();
}

/** 규칙 하나: 이름과 버전. 서버의 RULE_NAME · MAX_RULE_VERSION(apps/server/src/fields.mjs)과 같은 범위 */
const RULE = /^`?([a-z0-9][a-z0-9-]{0,63}) v([1-9]\d{0,3})`?$/;

/** 처리 기록 줄에서 `- 적용한 규칙: 이름 v버전 · …` 을 읽는다. 버전을 읽지 못하면 적힌 글자를 이름으로 둔다 */
export function rulesOf(lines: string[]): AppliedRule[] | undefined {
  const value = lastValueOf(lines, '적용한 규칙');
  if (!value) return undefined;
  if (value === '없음') return [];
  const found = new Map<string, AppliedRule>();
  for (const part of value.split(/\s*[·,]\s*/).filter(Boolean)) {
    const m = part.match(RULE);
    found.set(part, m ? { name: m[1], version: Number(m[2]) } : { name: part });
  }
  return [...found.values()];
}

/** 처리 기록을 반려마다 나눈다. approved 는 마지막 처리를 승인했는지(frontmatter 의 reviewed) */
export function roundsOf(text: string, approved: boolean): RecordRound[] {
  const rounds: RecordRound[] = [];
  let lines: string[] = [];
  const close = (verdict?: RecordRound['verdict']) => {
    const written = lines.filter((line) => !/^- 반려 (유형|메모):/.test(line));
    lines = [];
    if (!written.length) return;
    const at = written
      .filter((line) => line.startsWith('### '))
      .at(-1)
      ?.match(/\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?/)?.[0];
    rounds.push({ at, rules: rulesOf(written), verdict });
  };
  for (const line of recordLines(text)) {
    if (line.startsWith(REJECT_HEADING)) close('rejected');
    else lines.push(line);
  }
  close(approved ? 'approved' : undefined);
  return rounds;
}

/** 화면에 보일 규칙 이름 */
export const ruleLabel = (rule: AppliedRule): string =>
  rule.version === undefined ? rule.name : `${rule.name} v${rule.version}`;
