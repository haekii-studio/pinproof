import { RecaptureTarget } from './messages';
import { findResultHeading, parseItemDetail } from './markdown';
import { Item } from './types';

/** md 에 적힌 증거 uid(없으면 빈 값) */
export function itemUidOf(text: string): string {
  return text.match(/^---\r?\n[\s\S]*?^uid: "?([^"\r\n]*)"?\s*$/m)?.[1] ?? '';
}

/** 항목의 처리 회차. 다시 처리되면(처리 기록이 달라지면) 값이 달라진다. 메모나 카테고리를 고친 것은 같은 회차다 */
export function reviewKeyOf(text: string): string {
  const at = findResultHeading(text);
  return `${itemUidOf(text)}\n${at === -1 ? '' : text.slice(at).trim()}`;
}

/** 다시 찍을 자리. 편집용 원본이 없으면 md 에 적힌 주소와 selector 로 만든다. 자리를 알 수 없으면 null */
export function recaptureTargetOf(text: string, model: Item | undefined): RecaptureTarget | null {
  const e = model?.evidence;
  if (e && e.uid === (itemUidOf(text) || e.uid)) {
    if (e.kind === 'region') {
      if (!e.rect || !e.anchor) return null;
      return { url: e.url, region: { rect: e.rect, anchor: e.anchor, children: (e.children ?? []).map((c) => c.selector) } };
    }
    if (!e.selector) return null;
    return { url: e.url, selector: e.selector, tag: e.tag, quote: e.quote, text: e.text, viewTop: e.viewTop };
  }
  const d = parseItemDetail(text, '', false, '', '');
  if (!d?.url || !d.selector) return null;
  const exact = quotedTextOf(text);
  if (d.kind === 'text' && !exact) return null;
  return { url: d.url, selector: d.selector, quote: exact ? { exact } : undefined };
}

/** md 에 적힌, 담을 때 고른 글자(텍스트 항목) */
export function quotedTextOf(text: string): string | undefined {
  return text.match(/^- 선택한 텍스트: "(.*)"$/m)?.[1];
}

/** md 에 적힌, 담을 때의 화면 폭 */
export function capturedWidthOf(text: string): number | undefined {
  const px = text.match(/^- 화면 폭: (\d+)px$/m)?.[1];
  return px ? Number(px) : undefined;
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
  const [branch = '', commit = '', ...rest] = value.split(' · ').map((s) => s.trim());
  const folder = rest.join(' · ');
  return branch ? { branch, commit, folder } : null;
}

/** 연결한 폴더에 지금 꺼내 둔 브랜치(분리된 HEAD 면 branch 는 null) */
export interface GitPlace {
  branch: string | null;
  commit: string | null;
}

/** 고친 코드가 연결한 폴더에 꺼내 둔 코드와 다른 곳에 있으면 그 곳을 사람이 읽을 말로. 같거나 알 수 없으면 null */
export function fixElsewhere(place: FixPlace | null, git: GitPlace | null): string | null {
  if (!place) return null;
  const otherFolder = !!place.folder && place.folder !== MAIN_WORKTREE;
  const current = git?.branch ?? git?.commit?.slice(0, 7) ?? null;
  const otherBranch = current !== null && place.branch !== current;
  if (!otherFolder && !otherBranch) return null;
  return [place.branch, otherFolder ? place.folder : ''].filter(Boolean).join(' · ');
}
