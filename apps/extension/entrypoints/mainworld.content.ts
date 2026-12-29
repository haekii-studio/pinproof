import { detectReact } from '@/lib/adapters/react';
import {
  BRIDGE_KEY,
  BridgeRequest,
  BridgeResponse,
  TARGET_ATTR,
} from '@/lib/messages';

/**
 * 페이지 JS와 같은 MAIN world에서 document_start에 실행된다.
 * 프레임워크 어댑터(React fiber는 MAIN world에서만 보임)를 맡는다.
 * isolated world의 선택 도구와는 window.postMessage로만 통신한다.
 */
export default defineContentScript({
  matches: ['http://localhost/*', 'http://127.0.0.1/*'],
  world: 'MAIN',
  runAt: 'document_start',
  allFrames: false,
  main() {
    window.addEventListener('message', async (ev) => {
      if (ev.source !== window) return;
      const msg = ev.data as BridgeRequest;
      if (!msg || msg.key !== BRIDGE_KEY || msg.dir !== 'req') return;

      let data: unknown = null;
      if (msg.op === 'component') {
        const el = document.querySelector(`[${TARGET_ATTR}="${msg.target}"]`);
        try {
          data = el ? await detectReact(el) : null;
        } catch {
          data = null;
        }
      }
      const res: BridgeResponse = {
        key: BRIDGE_KEY,
        dir: 'res',
        id: msg.id,
        data,
      };
      window.postMessage(res, location.origin);
    });
  },
});
