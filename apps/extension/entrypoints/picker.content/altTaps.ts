/** 짧게 누른 것으로 보는 시간. 길게 누르면 요소 모드의 페이지 조작이다 */
const TAP_MS = 300;
/** 두 번 사이의 간격 */
const BETWEEN_MS = 400;

type Key = Pick<KeyboardEvent, 'key' | 'timeStamp' | 'repeat' | 'shiftKey' | 'ctrlKey' | 'metaKey'>;

/** Alt(Option) 만 짧게 두 번 눌렀는지. 사이에 다른 키나 클릭이 끼면 처음부터 다시 센다 */
export class AltTaps {
  private down: number | null = null;
  private last: number | null = null;

  reset() {
    this.down = null;
    this.last = null;
  }

  onDown(e: Key) {
    if (e.key !== 'Alt' || e.shiftKey || e.ctrlKey || e.metaKey) return this.reset();
    if (!e.repeat) this.down = e.timeStamp;
  }

  /** 두 번째 손을 뗄 때 true */
  onUp(e: Key): boolean {
    const down = this.down;
    this.down = null;
    if (e.key !== 'Alt' || down === null || e.timeStamp - down > TAP_MS) {
      this.last = null;
      return false;
    }
    const twice = this.last !== null && down - this.last <= BETWEEN_MS;
    this.last = twice ? null : e.timeStamp;
    return twice;
  }
}
