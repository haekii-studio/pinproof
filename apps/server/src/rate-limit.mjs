// 고정 창 요청 제한. 키(설치 id · 주소)마다 창 안에서 쓸 수 있는 수를 센다. 서버 한 대 안의 메모리에만 둔다.

/**
 * @param {{ limit: number, windowMs: number, now?: () => number }} options
 */
export function createLimiter({ limit, windowMs, now = Date.now }) {
  /** @type {Map<string, { start: number, used: number }>} */
  const windows = new Map();

  /** @param {string} key */
  function current(key) {
    const t = now();
    let w = windows.get(key);
    if (!w || t - w.start >= windowMs) {
      w = { start: t, used: 0 };
      windows.set(key, w);
      if (windows.size > 10000) sweep(t);
    }
    return w;
  }

  /** @param {number} t */
  function sweep(t) {
    for (const [k, w] of windows) if (t - w.start >= windowMs) windows.delete(k);
  }

  return {
    /**
     * 남은 양이 n 이상인지 본다. 쓰지는 않는다.
     * @param {string} key
     * @param {number} [n]
     * @returns {{ ok: true } | { ok: false, retryAfter: number }} retryAfter 는 초
     */
    check(key, n = 1) {
      const w = current(key);
      if (limit > 0 && w.used + n > limit) {
        return { ok: false, retryAfter: Math.max(1, Math.ceil((w.start + windowMs - now()) / 1000)) };
      }
      return { ok: true };
    },
    /** @param {string} key @param {number} [n] */
    take(key, n = 1) {
      current(key).used += n;
    },
  };
}
