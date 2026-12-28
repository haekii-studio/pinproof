import { describe, expect, it } from 'vitest';
import { AltTaps } from '../entrypoints/picker.content/altTaps';

const key = (timeStamp: number, over = {}) => ({ key: 'Alt', timeStamp, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, ...over });
const tap = (t: AltTaps, at: number, held = 80) => (t.onDown(key(at)), t.onUp(key(at + held)));

describe('Alt 두 번', () => {
  it('짧게 두 번이면 켜지고, 이어진 세 번째는 새로 센다', () => {
    const t = new AltTaps();
    expect([tap(t, 0), tap(t, 200), tap(t, 400), tap(t, 600)]).toEqual([false, true, false, true]);
  });

  it('길게 누르거나 사이가 뜨면 아니다', () => {
    const t = new AltTaps();
    expect([tap(t, 0, 900), tap(t, 1000), tap(t, 2000), tap(t, 2200, 900)]).toEqual([false, false, false, false]);
  });

  it('사이에 클릭이나 다른 키가 끼면 아니다', () => {
    const t = new AltTaps();
    tap(t, 0);
    t.reset();
    expect(tap(t, 200)).toBe(false);
    t.onDown(key(300));
    t.onDown(key(320, { key: 'Shift', shiftKey: true }));
    expect(t.onUp(key(350))).toBe(false);
    expect(tap(t, 400)).toBe(false);
  });
});
