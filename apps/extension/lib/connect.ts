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
export async function connectFolder(origin: string, root: FileSystemDirectoryHandle, opts: ConnectOptions): Promise<boolean> {
  const plan = await planSetup(root);
  if (plan.legacy && !(await opts.confirmLegacy())) return false;
  if (plan.workflow || plan.exclude || plan.legacy) await applySetup(root);
  await setHandle(origin, root);
  return true;
}

/** manifest 에 고정으로 들어 있는 로컬 개발 주소 */
export const LOCAL_PATTERNS = ['http://localhost/*', 'http://127.0.0.1/*'];
/** 검수 촬영이 다른 주소로 옮겨도 아이콘 없이 찍게 하는 선택 권한. 화면 찍기에만 쓴다 */
export const ALL_URLS = '<all_urls>';

/**
 * 사용자가 [이 사이트에서 켜기]로 켠 사이트(origin 패턴). <all_urls> 를 받으면 권한만으로는 어느 사이트를 켰는지 알 수 없어 따로 기억한다.
 * 예전 버전이 권한으로만 켠 사이트는 권한 목록에 그 패턴이 그대로 있어 함께 센다
 */
const SITES_KEY = 'pinproof.sites';
export async function enabledSites(): Promise<string[]> {
  const stored = ((await chrome.storage.local.get(SITES_KEY))[SITES_KEY] as string[] | undefined) ?? [];
  const { origins = [] } = await chrome.permissions.getAll();
  // manifest 에 처음부터 <all_urls> 가 있는 빌드(E2E)는 모든 사이트를 켠 것으로 본다. 선택 권한으로 받은 <all_urls> 는 화면 찍기에만 쓴다
  const everywhere = (chrome.runtime.getManifest().host_permissions ?? []).includes(ALL_URLS);
  const granted = origins.filter((o) => !LOCAL_PATTERNS.includes(o) && (o !== ALL_URLS || everywhere));
  const covered = await Promise.all(stored.map((o) => chrome.permissions.contains({ origins: [o] }).catch(() => false)));
  return [...new Set([...granted, ...stored.filter((_, i) => covered[i])])];
}
export async function markSite(pattern: string, on: boolean): Promise<void> {
  const stored = ((await chrome.storage.local.get(SITES_KEY))[SITES_KEY] as string[] | undefined) ?? [];
  const next = on ? [...new Set([...stored, pattern])] : stored.filter((o) => o !== pattern);
  await chrome.storage.local.set({ [SITES_KEY]: next });
}

/** 로컬 개발 주소(localhost·127.0.0.1)인지. 여기서는 따로 켜지 않아도 동작한다 */
export function isSupportedUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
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
