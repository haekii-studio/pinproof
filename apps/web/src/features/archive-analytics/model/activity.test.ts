import { describe, expect, it } from 'vitest';
import type { ArchiveEntry } from '@/entities/handoff/model/archive-entry';
import { cellKey, chartAxes, itemsUntil, matchesFocus } from './activity';

const item = (id: number, category: string, kind: string, created?: string) =>
  ({ id, category, kind, created }) as ArchiveEntry;

const items = [
  item(1, '버그', 'element', '2026-12-02T09:00'),
  item(2, '문구', 'text', '2026-12-01T09:00'),
  item(3, '버그', 'element', '2026-12-02T10:00'),
  item(4, '버그', 'region'),
];

describe('dashboard charts', () => {
  it('날짜 순서로 쌓고, 다 재생하면 전체와 같다', () => {
    const { dates, cells, max } = chartAxes(items);
    expect(dates).toEqual(['2026-12-01', '2026-12-02']);
    expect(cells.get(cellKey('element', '2026-12-02'))).toBe(2);
    expect(max).toBe(2);
    // 날짜를 모르는 항목은 처음부터 보인다
    expect(itemsUntil(items, dates, 0).map((i) => i.id)).toEqual([4]);
    expect(itemsUntil(items, dates, 1).map((i) => i.id)).toEqual([2, 4]);
    expect(itemsUntil(items, dates, 2)).toBe(items);
  });

  it('가리킨 카테고리 · 유형 · 날짜의 몫만 남긴다', () => {
    const ids = (focus: Parameters<typeof matchesFocus>[1]) =>
      items.filter((i) => matchesFocus(i, focus)).map((i) => i.id);
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ category: '버그' })).toEqual([1, 3, 4]);
    expect(ids({ kind: 'element', date: '2026-12-02' })).toEqual([1, 3]);
  });
});
