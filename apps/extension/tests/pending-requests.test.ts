import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPendingCounter, isAppRequest } from '../lib/pending-requests';

class FakeXHR extends EventTarget {
  open(_method: string, _url: string | URL) {}

  send() {}

  complete() {
    this.dispatchEvent(new Event('loadend'));
  }
}

const originalOpen = FakeXHR.prototype.open;
const originalSend = FakeXHR.prototype.send;

beforeEach(() => {
  vi.stubGlobal('location', new URL('http://localhost/dashboard'));
  vi.stubGlobal('window', { fetch: vi.fn() });
  vi.stubGlobal('XMLHttpRequest', FakeXHR);
});

afterEach(() => {
  FakeXHR.prototype.open = originalOpen;
  FakeXHR.prototype.send = originalSend;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('pending request counter', () => {
  it('ignores dev server assets and HMR requests', () => {
    expect(isAppRequest('/api/nodes')).toBe(true);
    expect(isAppRequest('/@vite/client')).toBe(false);
    expect(isAppRequest('/src/App.tsx?t=123')).toBe(false);
    expect(isAppRequest('/_next/static/chunk.js')).toBe(false);
    expect(isAppRequest('/page?_rsc=abc')).toBe(false);
    expect(isAppRequest('/logo.svg')).toBe(false);
  });

  it('counts fetch until it settles, including failures', async () => {
    let finish!: (response: Response) => void;
    let fail!: (reason: Error) => void;
    window.fetch = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (finish = resolve)))
      .mockImplementationOnce(() => new Promise<Response>((_resolve, reject) => (fail = reject)));
    const pending = installPendingCounter();

    const ok = window.fetch('/api/one');
    const broken = window.fetch('/api/two');
    expect(pending()).toBe(2);
    finish(new Response('{}'));
    await ok;
    expect(pending()).toBe(1);
    fail(new Error('down'));
    await expect(broken).rejects.toThrow('down');
    expect(pending()).toBe(0);
  });

  it('does not count asset fetches', async () => {
    window.fetch = vi.fn().mockResolvedValue(new Response(''));
    const pending = installPendingCounter();
    const asset = window.fetch('/@vite/client');
    expect(pending()).toBe(0);
    await asset;
  });

  it('keeps the count right when an XHR object is reused', () => {
    const pending = installPendingCounter();
    const xhr = new FakeXHR();
    for (let i = 0; i < 3; i++) {
      xhr.open('GET', '/api/again');
      xhr.send();
      expect(pending()).toBe(1);
      xhr.complete();
      expect(pending()).toBe(0);
    }
  });

  it('does not leave a pending request when XHR send throws', () => {
    FakeXHR.prototype.send = () => { throw new Error('InvalidState'); };
    const pending = installPendingCounter();
    const xhr = new FakeXHR();
    xhr.open('GET', '/api/broken');
    expect(() => xhr.send()).toThrow('InvalidState');
    expect(pending()).toBe(0);
  });
});
