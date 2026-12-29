import { setHandle } from './db';
import { applySetup, planSetup } from './fs';

/** 이전 이름(.bugnotes/)을 옮길 때만 묻는 문구 — 옮긴 뒤 .bugnotes/ 와 /bugnotes 커맨드를 지우므로 */
export const LEGACY_CONFIRM =
  '이전 이름(BugNotes)의 .bugnotes/ 폴더가 있습니다. .pinproof/ 로 옮기고 연결할까요?\n\n- 기록·스크린샷·보관함 복사 (이미 있는 파일은 덮어쓰지 않음)\n- 모두 옮기면 .bugnotes/ 와 이전 커맨드 /bugnotes 삭제';

export interface ConnectOptions {
  /** .bugnotes/ 가 있을 때만 부른다. false 면 아무것도 쓰지 않는다 */
  confirmLegacy: () => boolean | Promise<boolean>;
}

/**
 * 고른 폴더에 필요한 파일(.pinproof/ · exclude)을 만들고 앱 origin과 연결한다. 연결 버튼을 누른 것이 동의다(확인 창 없음).
 */
export async function connectFolder(
  origin: string,
  root: FileSystemDirectoryHandle,
  opts: ConnectOptions,
): Promise<boolean> {
  const plan = await planSetup(root);
  if (plan.legacy && !(await opts.confirmLegacy())) return false;
  if (plan.workflow || plan.exclude || plan.legacy) await applySetup(root);
  await setHandle(origin, root);
  return true;
}

/** manifest 에 고정으로 들어 있는 로컬 개발 주소 */
export const LOCAL_PATTERNS = ['http://localhost/*', 'http://127.0.0.1/*'];

/** 로컬 개발 주소(localhost·127.0.0.1)인지. 여기서는 따로 켜지 않아도 동작한다 */
export function isSupportedUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (
      u.protocol === 'http:' &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

/** 사이트별로 켤 수 있는 주소(http/https)면 권한 패턴(예: http://192.168.0.92/*), 아니면 null. 포트는 패턴에 넣지 않는다 */
export function sitePattern(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return null;
  }
}

export function routeOf(url: string): string {
  const u = new URL(url);
  return u.pathname + (u.hash.startsWith('#/') ? u.hash : '');
}
