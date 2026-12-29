import type { ToKeeper } from './messages';

/** entrypoints/keeper 의 빌드 결과 */
const KEEPER_PAGE = 'keeper.html';

async function openKeeper(): Promise<void> {
  const open = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (open.length) return;
  await chrome.offscreen.createDocument({
    url: KEEPER_PAGE,
    // Chrome 이 정한 이유 목록에 폴더 핸들이 없어 가장 가까운 것을 고른다
    reasons: [chrome.offscreen.Reason.BLOBS],
    justification:
      '패널을 닫아도 연결한 프로젝트 폴더의 핸들을 쥐고 있어 권한이 이어지게 합니다.',
  });
}

/**
 * 권한을 받은 폴더를 패널이 닫힌 뒤에도 이어지게 한다. Chrome 을 끄거나 확장프로그램을 다시 켜면 풀린다.
 * 실패해도 다음에 패널을 열 때 [폴더 다시 연결] 이 나올 뿐이라 오류를 알리지 않는다.
 */
export async function keepFolder(origin: string): Promise<void> {
  // 창 두 개의 패널이 동시에 만들면 하나는 실패한다. 문서는 하나 있으므로 이어서 보낸다
  await openKeeper().catch(() => {});
  await chrome.runtime
    .sendMessage({ type: 'bn:keep-folder', origin } satisfies ToKeeper)
    .catch(() => {});
}
