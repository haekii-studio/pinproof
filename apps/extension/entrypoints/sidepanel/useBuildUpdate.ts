import { useEffect, useRef, useState } from 'react';
import { APPLIED_KEY, hasNewBuild, UPDATE_WORKFLOW_KEY } from '@/lib/build';
import type { ToContent } from '@/lib/messages';

const CHECK_MS = 5000;
const BLOCKED_MS = 3500;

/** 페이지 위 팝오버에 쓰다 만 메모가 있거나, 담은 것을 패널로 보내는 중인 탭이 있는지 */
async function draftingOnPage(): Promise<boolean> {
  const tabs = await chrome.tabs.query({});
  const ask = async (id: number) => {
    const reply = (await chrome.tabs.sendMessage(id, {
      type: 'bn:drafting',
    } satisfies ToContent)) as { drafting?: boolean } | undefined;
    return reply?.drafting === true;
  };
  const replies = await Promise.all(
    tabs.map((t) =>
      t.id === undefined || t.discarded ? false : ask(t.id).catch(() => false),
    ),
  );
  return replies.includes(true);
}

/** 패널에 쓰다 만 글(data-draft 를 붙인 입력칸)이 있는지. 항목 메모는 쓰는 즉시 저장 대기에 들어가 saving 으로 본다 */
const draftingInPanel = () =>
  [...document.querySelectorAll<HTMLInputElement>('input[data-draft]')].some(
    (el) => el.value.trim() !== '',
  );

/**
 * Chrome 이 읽는 폴더에 새 빌드가 있으면 ready. apply 는 확장프로그램을 다시 켜 그 빌드로 바꾼다(패널은 닫힌다).
 * 폴더를 연결한 화면이면 그 origin 을 넘겨, 다시 켜진 뒤 처리 절차까지 바꾸게 한다.
 * 다시 켜면 잃는 것(끝나지 않은 저장 · 쓰다 만 메모)이 있으면 켜지 않고 이유를 blocked 에 둔다
 */
export function useBuildUpdate(saving: boolean) {
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const savingRef = useRef(saving);
  savingRef.current = saving;

  useEffect(() => {
    let live = true;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const found = await hasNewBuild();
      if (live) setReady(found);
    };
    void check();
    const timer = window.setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  useEffect(() => {
    if (!blocked) return;
    const timer = window.setTimeout(() => setBlocked(null), BLOCKED_MS);
    return () => window.clearTimeout(timer);
  }, [blocked]);

  const apply = async (linkedOrigin: string | null) => {
    setBlocked(null);
    const drafting = draftingInPanel() || (await draftingOnPage());
    // 버튼이 뜬 뒤에 다시 빌드를 시작했을 수 있다. 다 만들어진 빌드가 있을 때만 켠다
    if (!(await hasNewBuild())) return setReady(false);
    if (savingRef.current)
      return setBlocked('저장이 끝나지 않은 항목이 있습니다');
    if (drafting) return setBlocked('작성 중인 메모가 있습니다');
    await chrome.storage.local.set({
      [APPLIED_KEY]: true,
      [UPDATE_WORKFLOW_KEY]: linkedOrigin,
    });
    chrome.runtime.reload();
  };

  return { ready, blocked, apply };
}
