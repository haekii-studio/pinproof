import { beforeEach, describe, expect, it } from 'vitest';
import { ChordTaps } from '../entrypoints/picker.content/chordTaps';

let t: ChordTaps;
let held: Set<string>;
const event = (key: string, timeStamp: number) => ({
  key,
  timeStamp,
  repeat: false,
  metaKey: false,
  shiftKey: held.has('Shift'),
  ctrlKey: held.has('Control'),
  altKey: held.has('Alt'),
});
const down = (key: string, at: number) => (
  held.add(key),
  t.onDown(event(key, at))
);
const up = (key: string, at: number) => (
  held.delete(key),
  t.onUp(event(key, at))
);
/** 둘을 함께 눌렀다 뗀다 */
const both = (at: number, hold = 80, [a, b] = ['Control', 'Alt']) => {
  down(a, at);
  down(b, at + 10);
  return [up(b, at + 10 + hold), up(a, at + 20 + hold)].some(Boolean);
};

beforeEach(() => {
  t = new ChordTaps();
  held = new Set();
});

describe('Ctrl + Alt 두 번', () => {
  it('함께 짧게 두 번이면 켜지고, 누르는 순서는 상관없다', () => {
    expect([
      both(0),
      both(300, 80, ['Alt', 'Control']),
      both(600),
      both(900),
    ]).toEqual([false, true, false, true]);
  });

  it('Ctrl 을 누른 채 Alt 만 두 번 눌러도 된다', () => {
    down('Control', 0);
    down('Alt', 50);
    expect(up('Alt', 120)).toBe(false);
    down('Alt', 250);
    expect(up('Alt', 320)).toBe(true);
  });

  it('하나만 두 번 누르면 아니다', () => {
    down('Alt', 0);
    expect(up('Alt', 80)).toBe(false);
    down('Alt', 200);
    expect(up('Alt', 280)).toBe(false);
  });

  it('길게 누르거나 사이가 뜨면 아니다', () => {
    expect([both(0, 900), both(1100), both(2500), both(2800, 900)]).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('사이에 클릭이나 다른 키가 끼면 아니다', () => {
    both(0);
    t.reset();
    expect(both(300)).toBe(false);
    down('Shift', 450);
    up('Shift', 480);
    expect(both(500)).toBe(false);
  });
});
