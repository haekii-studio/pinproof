/** 짧게 누른 것으로 보는 시간 */
const TAP_MS = 400;
/** 두 번 사이의 간격 */
const BETWEEN_MS = 500;

type Key = Pick<
  KeyboardEvent,
  'key' | 'timeStamp' | 'repeat' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'
>;

const isPart = (key: string) => key === 'Control' || key === 'Alt';

/**
 * Ctrl + Alt(Option) 를 짧게 두 번 눌렀는지. 둘이 함께 눌린 동안을 한 번으로 세므로,
 * 하나를 누른 채 다른 하나만 두 번 눌러도 된다. 사이에 다른 키나 클릭이 끼면 처음부터 다시 센다
 */
export class ChordTaps {
  private down: number | null = null;
  private last: number | null = null;

  reset() {
    this.down = null;
    this.last = null;
  }

  onDown(e: Key) {
    if (!isPart(e.key) || e.shiftKey || e.metaKey) return this.reset();
    if (e.ctrlKey && e.altKey && !e.repeat) this.down = e.timeStamp;
  }

  /** 두 번째에서 둘 중 하나를 뗄 때 true */
  onUp(e: Key): boolean {
    const down = this.down;
    if (down === null || !isPart(e.key)) return false;
    this.down = null;
    const quick = e.timeStamp - down <= TAP_MS;
    const twice = quick && this.last !== null && down - this.last <= BETWEEN_MS;
    this.last = quick && !twice ? e.timeStamp : null;
    return twice;
  }
}
