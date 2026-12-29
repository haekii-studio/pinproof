import { useCallback, useState } from 'react';
import { Item, ItemSummary, PendingItemSave } from '@/lib/types';

/**
 * 이 패널이 맡아 진행하는 저장 하나. 메모는 고치기 시작할 때부터(파일에 쓰기 전 600ms 포함) 쓰기가 끝날 때까지다.
 * - edit: 담기 · 메모 · 옮기기. 끝나기 전에 넘기면 에이전트가 고치기 전 내용을 읽는다
 * - sent: 넘긴 시각만 남긴다. 넘긴 내용은 그대로라 버튼을 끄지 않는다
 * - retry: 저장 대기 상자에서 누른 다시 시도. 누른 상자가 사라지지 않게 둔다
 */
export interface ActiveSave {
  uid: string;
  app: string;
  id: number;
  category: string;
  kind: 'edit' | 'sent' | 'retry';
}

type ItemRef = Pick<ItemSummary, 'app' | 'id'>;

/** 저장 대기 상자에 보일 자료: 실패한 저장과, 이 패널이 맡지 않은 저장(패널을 닫아 끝나지 못한 것) */
export function leftoverSaves(
  pending: PendingItemSave[],
  active: ActiveSave[],
): PendingItemSave[] {
  return pending.filter(
    (save) =>
      save.error ||
      !active.some(
        (a) => a.kind !== 'retry' && a.uid === save.item.evidence.uid,
      ),
  );
}

export function isItemSaving(active: ActiveSave[], item: ItemRef): boolean {
  return active.some(
    (a) => a.kind !== 'sent' && a.id === item.id && a.app === item.app,
  );
}

/** 옮기는 동안에는 원래 카테고리(items 에 든 것)와 옮길 카테고리(저장할 값) 둘 다 저장 중이다 */
export function isCategorySaving(
  active: ActiveSave[],
  app: string | null,
  name: string,
  items: ItemRef[],
): boolean {
  return (
    active.some(
      (a) => a.kind !== 'sent' && a.app === app && a.category === name,
    ) || items.some((item) => isItemSaving(active, item))
  );
}

/** 이 패널이 맡은 저장 목록. holdSave 가 돌려준 함수를 부르면 맡은 것을 내려놓는다(여러 번 불러도 된다) */
export function useActiveSaves() {
  const [activeSaves, setActiveSaves] = useState<ActiveSave[]>([]);
  const holdSave = useCallback(
    (item: Item, kind: ActiveSave['kind']): (() => void) => {
      const save: ActiveSave = {
        uid: item.evidence.uid,
        app: item.app,
        id: item.id,
        category: item.category,
        kind,
      };
      setActiveSaves((saves) => [...saves, save]);
      return () => setActiveSaves((saves) => saves.filter((s) => s !== save));
    },
    [],
  );
  return { activeSaves, holdSave };
}
