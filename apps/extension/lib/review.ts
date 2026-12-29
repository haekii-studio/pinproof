import {
  appendResult,
  findResultHeading,
  withField,
  withStatus,
} from './markdown';
import { nowStamp } from './stamp';

/** md 에 적힌 증거 uid(없으면 빈 값) */
export function itemUidOf(text: string): string {
  return text.match(/^---\r?\n[\s\S]*?^uid: "?([^"\r\n]*)"?\s*$/m)?.[1] ?? '';
}

/** md 에 적힌, 담을 때 고른 글자(텍스트 항목) */
export function quotedTextOf(text: string): string | undefined {
  return text.match(/^- 선택한 텍스트: "(.*)"$/m)?.[1];
}

/** 에이전트가 처리 기록에 적은, 고친 코드가 있는 곳(`- 수정 위치: 브랜치 · 커밋 · 작업 폴더`) */
export interface FixPlace {
  branch: string;
  commit: string;
  folder: string;
}

export const MAIN_WORKTREE = '메인 워크트리';

/** 마지막 처리 기록의 수정 위치. 적지 않았거나 코드를 고치지 않았으면 null */
export function fixPlaceOf(text: string): FixPlace | null {
  const at = findResultHeading(text);
  if (at === -1) return null;
  const lines = [...text.slice(at).matchAll(/^- 수정 위치: (.+)$/gm)];
  const value = lines.at(-1)?.[1].trim();
  if (!value || value === '없음') return null;
  const [branch = '', commit = '', ...rest] = value
    .split(' · ')
    .map((s) => s.trim());
  const folder = rest.join(' · ');
  return branch ? { branch, commit, folder } : null;
}

/** 수정 위치를 짧게: 브랜치, 메인 워크트리가 아니면 워크트리 폴더 이름까지 */
export function placeLabel(place: FixPlace): string {
  const folder =
    place.folder && place.folder !== MAIN_WORKTREE
      ? place.folder
          .replace(/[\\/]+$/, '')
          .split(/[\\/]/)
          .pop()
      : '';
  return folder && folder !== place.branch
    ? `${place.branch} · ${folder}`
    : place.branch;
}

/** 반려 유형. 마지막(기타)만 메모가 꼭 있어야 한다 */
export const REJECT_TYPES = [
  '그대로임',
  '다르게 바뀜',
  '다른 곳이 깨짐',
  '기타',
] as const;
export type RejectType = (typeof REJECT_TYPES)[number];
export const needsNote = (type: RejectType) => type === '기타';

const REJECT_HEADING = '### 반려';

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

/** 반려된 적이 있으면 그 뒤에 새로 적힌 기록만. 새로 적힌 것이 없으면 전부. 제목 줄은 뺀다 */
export function latestOf(lines: string[]): string[] {
  const at = lines.findLastIndex((line) => line.startsWith(REJECT_HEADING));
  const after = lines
    .slice(at + 1)
    .filter((line) => !/^- 반려 (유형|메모):/.test(line));
  return (after.length ? after : lines).filter((line) => !line.startsWith('#'));
}

/** 서버로 보내는 원인 요약의 글자 수 상한(서버의 MAX_LENGTH.cause 와 같은 값) */
export const MAX_CAUSE = 500;

/**
 * 마지막 반려 뒤의 처리 기록에 적힌 원인 요약(`- 원인 요약: …`). 서버로 보내는 유일한 처리 기록이다.
 * 경로 · 주소 · 파일 이름으로 보이는 글자(`/`, `\`, `.` 바로 뒤의 영문)가 있거나 너무 길면 고쳐 보내지 않고 없는 것으로 본다
 */
export function causeOf(text: string): string | undefined {
  const lines = recordLines(text);
  const from = lines.findLastIndex((line) => line.startsWith(REJECT_HEADING));
  const cause = lines
    .slice(from + 1)
    .findLast((line) => line.startsWith('- 원인 요약:'))
    ?.replace('- 원인 요약:', '')
    .trim();
  if (!cause || cause === '없음' || cause.length > MAX_CAUSE) return undefined;
  return /[\\/]|\.[A-Za-z]/.test(cause) ? undefined : cause;
}

/** 승인: 검수한 시각을 적는다(보관함으로 옮기는 것은 부르는 쪽) */
export const approvedText = (text: string, at = nowStamp()) =>
  withField(text, 'reviewed', at);

/** 반려: 이유를 처리 기록에 남기고, 다시 처리할 항목(대기, 넘김 시각 없음)으로 돌린다 */
export function rejectedText(
  text: string,
  type: RejectType,
  note: string,
  at = nowStamp(),
): string {
  const block = [
    `${REJECT_HEADING} ${at}`,
    '',
    `- 반려 유형: ${type}`,
    ...(note ? [`- 반려 메모: ${note}`] : []),
  ].join('\n');
  return appendResult(withField(withStatus(text, '대기'), 'sent'), block);
}
