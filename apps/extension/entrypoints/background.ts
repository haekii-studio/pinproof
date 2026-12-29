import { BRAND } from '@pinproof/shared';
import { APPLIED_KEY } from '@/lib/build';
import { LOCAL_PATTERNS } from '@/lib/connect';
import { HIDDEN_TAB, ToBackground } from '@/lib/messages';

/** wxt.config.ts 가 빌드할 때 넣는 값 */
declare const __BUILD_ID__: string;

const SCRIPT_IDS = ['pp-mainworld', 'pp-picker'];

/**
 * 사용자가 켠 사이트(선택 권한으로 받은 origin)에 선택 도구·MAIN world 스크립트를 등록한다.
 * localhost·127.0.0.1 은 manifest 에 이미 있어 제외한다(두 번 들어가지 않게).
 */
let syncing: Promise<void> = Promise.resolve();
function syncSiteScripts() {
  syncing = syncing
    .then(async () => {
      const { origins = [] } = await chrome.permissions.getAll();
      const sites = origins.filter((o) => !LOCAL_PATTERNS.includes(o));
      const existing = await chrome.scripting.getRegisteredContentScripts({
        ids: SCRIPT_IDS,
      });
      if (existing.length)
        await chrome.scripting.unregisterContentScripts({
          ids: existing.map((s) => s.id),
        });
      if (sites.length === 0) return;
      await chrome.scripting.registerContentScripts([
        {
          id: 'pp-mainworld',
          js: ['content-scripts/mainworld.js'],
          matches: sites,
          excludeMatches: LOCAL_PATTERNS,
          runAt: 'document_start',
          world: 'MAIN',
        },
        {
          id: 'pp-picker',
          js: ['content-scripts/picker.js'],
          matches: sites,
          excludeMatches: LOCAL_PATTERNS,
          runAt: 'document_idle',
        },
      ]);
    })
    .catch((e) => console.error(`${BRAND}: 사이트 스크립트 등록 실패`, e));
  return syncing;
}

/**
 * 패널의 [새 버전 적용] 으로 다시 켜졌으면, 열어 둔 개발 화면 탭을 새로고침한다.
 * 이미 떠 있던 페이지의 스크립트는 옛 확장프로그램의 것이라 패널과 이어지지 않는다.
 */
async function refreshTabsAfterApply() {
  const { [APPLIED_KEY]: applied } =
    await chrome.storage.local.get(APPLIED_KEY);
  if (!applied) return;
  await chrome.storage.local.remove(APPLIED_KEY);
  await syncSiteScripts();
  const { origins = [] } = await chrome.permissions.getAll();
  const tabs = await chrome.tabs.query({
    url: [...LOCAL_PATTERNS, ...origins.filter((o) => o.startsWith('http'))],
  });
  await Promise.all(
    tabs.map((t) =>
      t.id === undefined || t.discarded
        ? undefined
        : chrome.tabs.reload(t.id).catch(() => {}),
    ),
  );
}

export default defineBackground(() => {
  // openPanelOnActionClick 으로 열면 Chrome 이 activeTab 을 주지 않아 스크린샷을 찍을 수 없다. 클릭을 직접 받아 연다.
  // 예전 버전이 켜 둔 설정이 프로필에 남아 있으므로 끄는 것까지 한다
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: false })
    .catch(() => {});
  chrome.action.onClicked.addListener((tab) => {
    chrome.sidePanel
      .open({ windowId: tab.windowId })
      .catch((e) => console.error(`${BRAND}: 패널을 열지 못함`, e));
  });
  syncSiteScripts();
  refreshTabsAfterApply().catch((e) =>
    console.error(`${BRAND}: 새 버전을 적용한 뒤 탭을 새로고침하지 못함`, e),
  );
  chrome.permissions.onAdded.addListener(() => syncSiteScripts());
  chrome.permissions.onRemoved.addListener(() => syncSiteScripts());

  chrome.runtime.onMessage.addListener(
    (msg: ToBackground, sender, sendResponse) => {
      if (msg?.type === 'bn:sync-sites') {
        syncSiteScripts().then(() => sendResponse({ ok: true }));
        return true;
      }
      if (msg?.type === 'bn:build') {
        sendResponse(__BUILD_ID__);
        return;
      }
      if (msg?.type !== 'bn:screenshot') return;
      const tab = sender.tab;
      if (tab?.id === undefined) {
        sendResponse({ error: '탭 정보를 알 수 없습니다.' });
        return;
      }
      const { id, windowId } = tab;
      // 창에서 보이는 탭이 찍히므로, 찍는 사이 사용자가 다른 탭으로 옮겼으면 그 그림은 버린다
      const active = async () => {
        if (!(await chrome.tabs.get(id)).active) throw new Error(HIDDEN_TAB);
      };
      active()
        .then(() => chrome.tabs.captureVisibleTab(windowId, { format: 'png' }))
        .then(async (dataUrl) => {
          await active();
          sendResponse({ dataUrl });
        })
        .catch((e) => sendResponse({ error: String(e) }));
      return true;
    },
  );
});
