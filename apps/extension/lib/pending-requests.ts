/** 개발 서버 자산·HMR·프레임워크 내부 요청은 세지 않는다 */
export function isAppRequest(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url, location.href);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const p = u.pathname;
  if (/^\/(_next|@vite|@react-refresh|@id|@fs|node_modules|__vite|sockjs-node)\b/.test(p)) return false;
  if (u.searchParams.has('_rsc') || u.searchParams.has('import') || u.searchParams.has('t') && /\.(t|j)sx?$/.test(p)) return false;
  if (/\.(js|mjs|cjs|ts|tsx|jsx|css|map|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|otf)$/.test(p)) return false;
  if (/hot-update|webpack-hmr|__webpack/.test(p)) return false;
  return true;
}

export function currentRoute(): string {
  return location.pathname + location.search + location.hash;
}

/**
 * MAIN world에서 fetch/XHR을 감싸 아직 응답이 오지 않은 요청 수만 센다.
 * 검수 재촬영이 화면이 다 그려졌는지(요청이 끝났는지) 판단할 때 쓴다.
 * URL·응답·헤더는 읽지도 저장하지도 않는다.
 */
export function installPendingCounter(): () => number {
  let pending = 0;

  const origFetch = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isAppRequest(url)) return origFetch.call(this, input, init);
    pending++;
    let call: Promise<Response>;
    try {
      call = origFetch.call(this, input, init);
    } catch (err) {
      pending--;
      throw err;
    }
    return call.finally(() => {
      pending--;
    });
  };

  const XHR = XMLHttpRequest.prototype;
  const origOpen = XHR.open;
  const origSend = XHR.send;
  const urls = new WeakMap<XMLHttpRequest, string>();
  XHR.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    urls.set(this, String(url));
    // @ts-expect-error 가변 인자 그대로 전달
    return origOpen.call(this, method, url, ...rest);
  } as typeof XHR.open;
  XHR.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = urls.get(this);
    if (url === undefined || !isAppRequest(url)) return origSend.call(this, body);
    pending++;
    const done = () => {
      pending--;
    };
    // 같은 객체로 여러 번 보낼 수 있어 요청마다 한 번만 듣는다
    this.addEventListener('loadend', done, { once: true });
    try {
      return origSend.call(this, body);
    } catch (err) {
      this.removeEventListener('loadend', done);
      pending--;
      throw err;
    }
  };

  return () => pending;
}
