import { getHandle } from '@/lib/db';
import type { ToKeeper } from '@/lib/messages';

/**
 * 화면에 보이지 않는 문서(offscreen). 연결한 폴더의 핸들을 쥐고 있기만 한다.
 * Chrome 은 핸들을 쥔 문서가 모두 닫히면 폴더 권한을 거두므로, 패널을 닫았다 열어도 이어지게 이 문서가 남아서 쥔다.
 */
const held = new Map<string, FileSystemDirectoryHandle>();

chrome.runtime.onMessage.addListener((msg: ToKeeper, _sender, sendResponse) => {
  if (msg?.type !== 'bn:keep-folder') return;
  getHandle(msg.origin)
    .then((handle) => {
      if (handle) held.set(msg.origin, handle);
    })
    .catch(() => {})
    .finally(() => sendResponse({ ok: held.has(msg.origin) }));
  return true;
});
