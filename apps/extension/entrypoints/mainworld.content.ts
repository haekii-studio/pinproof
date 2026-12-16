import { detectReact } from '@/lib/adapters/react';
import { BRIDGE_KEY, BridgeRequest, BridgeResponse, TARGET_ATTR } from '@/lib/messages';
import { installPendingCounter } from '@/lib/pending-requests';

/**
 * 페이지 JS와 같은 MAIN world에서 document_start에 실행된다.
 * ① 진행 중인 fetch/XHR 수 세기(검수 재촬영이 화면이 다 그려졌는지 판단. 첫 요청부터 세려고 가장 먼저 설치)
 * ② 프레임워크 어댑터(React fiber는 MAIN world에서만 보임)
 * isolated world의 선택 도구와는 window.postMessage로만 통신한다.
 */
export default defineContentScript({
  matches: ['http://localhost/*', 'http://127.0.0.1/*'],
  world: 'MAIN',
  runAt: 'document_start',
  allFrames: false,
  main() {
    const pendingRequests = installPendingCounter();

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
      } else if (msg.op === 'pending') {
        data = pendingRequests();
      }
      const res: BridgeResponse = { key: BRIDGE_KEY, dir: 'res', id: msg.id, data };
      window.postMessage(res, location.origin);
    });
  },
});
