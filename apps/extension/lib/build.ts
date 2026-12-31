import type { ToBackground } from './messages';

/**
 * 빌드가 끝난 뒤 마지막에 쓰는 파일(wxt.config.ts). 빌드마다 다른 값이 들어 있어, 실행 중인 빌드와 폴더의 빌드가 같은지 알 수 있다.
 * 빌드는 폴더를 비우고 시작하므로 이 파일이 있으면 나머지 파일도 다 쓰였다.
 */
export const BUILD_FILE = 'build.json';

/** 새 빌드로 다시 켜기 직전에 남기는 chrome.storage.local 키. 다시 켜진 background 가 보고 개발 화면 탭을 새로고침한다 */
export const APPLIED_KEY = 'pinproof.buildApplied';

/**
 * [업데이트] 로 다시 켜기 직전에 남기는 chrome.storage.local 키. 값은 누른 화면의 origin.
 * 새 빌드가 가진 처리 절차는 다시 켜진 뒤에야 알 수 있으므로, 그 origin 의 폴더가 이어지면 패널이 보고 처리 절차까지 바꾼다
 */
export const UPDATE_WORKFLOW_KEY = 'pinproof.updateWorkflow';

export function buildFileText(id: string): string {
  return `${JSON.stringify({ id })}\n`;
}

/** Chrome 이 읽는 폴더에 지금 있는 빌드의 값. 빌드하는 중이거나 읽지 못하면 null */
export async function readBuildId(): Promise<string | null> {
  try {
    const res = await fetch(chrome.runtime.getURL(BUILD_FILE), {
      cache: 'no-store',
    });
    const { id } = (await res.json()) as { id?: unknown };
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

/**
 * 실행 중인 빌드와 다른, 다 만들어진 빌드가 폴더에 있는지.
 * 패널은 열 때마다 폴더의 파일을 읽어 이미 새 빌드일 수 있으므로, 다시 켜야만 바뀌는 background 에 묻는다.
 * 답이 비어 있으면 이 기능이 없던 옛 빌드다.
 */
export async function hasNewBuild(): Promise<boolean> {
  const id = await readBuildId();
  if (id === null) return false;
  try {
    const running: unknown = await chrome.runtime.sendMessage({
      type: 'bn:build',
    } satisfies ToBackground);
    return running !== id;
  } catch {
    return false;
  }
}
