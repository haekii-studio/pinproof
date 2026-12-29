import { describe, expect, it } from 'vitest';
import {
  ActiveSave,
  isCategorySaving,
  isItemSaving,
  leftoverSaves,
} from '../entrypoints/sidepanel/useActiveSaves';
import type { PendingItemSave } from '../lib/types';

const app = 'http://localhost:3000';
const pending = (id: number, error?: string) =>
  ({
    item: {
      id,
      app,
      category: '카테고리 없음',
      evidence: { uid: `uid-${id}` },
    },
    error,
  }) as unknown as PendingItemSave;
const active = (
  id: number,
  kind: ActiveSave['kind'] = 'edit',
  category = '카테고리 없음',
): ActiveSave => ({ uid: `uid-${id}`, app, id, category, kind });
const ids = (saves: PendingItemSave[]) => saves.map((save) => save.item.id);

describe('저장 대기 상자에 보일 자료', () => {
  it('이 패널이 진행 중인 저장은 빼고, 맡지 않은 저장은 남긴다', () => {
    expect(
      ids(
        leftoverSaves(
          [pending(1), pending(2), pending(3)],
          [active(1), active(2, 'sent')],
        ),
      ),
    ).toEqual([3]);
  });
  it('실패한 저장은 다시 고치는 동안에도 남긴다', () => {
    expect(ids(leftoverSaves([pending(1, '실패')], [active(1)]))).toEqual([1]);
  });
  it('실패 이유가 없어도 다시 시도하는 동안 남긴다', () => {
    expect(ids(leftoverSaves([pending(1)], [active(1, 'retry')]))).toEqual([1]);
  });
});

describe('저장하는 동안 끌 버튼', () => {
  it('같은 주소의 그 항목만 끈다', () => {
    expect(isItemSaving([active(1)], { app, id: 1 })).toBe(true);
    expect(isItemSaving([active(1)], { app, id: 2 })).toBe(false);
    expect(
      isItemSaving([active(1)], { app: 'http://localhost:4000', id: 1 }),
    ).toBe(false);
  });
  it('항목이 든 카테고리와 옮길 카테고리만 끈다', () => {
    const moving = [active(1, 'edit', '버그')];
    expect(
      isCategorySaving(moving, app, '카테고리 없음', [{ app, id: 1 }]),
    ).toBe(true);
    expect(isCategorySaving(moving, app, '버그', [])).toBe(true);
    expect(isCategorySaving(moving, app, '개선', [{ app, id: 2 }])).toBe(false);
  });
  it('넘긴 시각만 저장할 때는 끄지 않는다', () => {
    expect(isItemSaving([active(1, 'sent')], { app, id: 1 })).toBe(false);
    expect(
      isCategorySaving([active(1, 'sent')], app, '카테고리 없음', [
        { app, id: 1 },
      ]),
    ).toBe(false);
  });
});
