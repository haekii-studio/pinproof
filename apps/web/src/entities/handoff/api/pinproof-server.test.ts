import { describe, expect, it } from 'vitest';
import { readHandoffs } from './pinproof-server';

const connection = { host: 'http://localhost:8787', token: 't' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const ids = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `e${from + i}` }));

describe('readHandoffs', () => {
  it('끝까지 나눠 읽고, 쪽이 밀려 겹친 사건은 한 번만 담는다', async () => {
    const urls: string[] = [];
    const found = await readHandoffs(connection, async (url, init) => {
      urls.push(url);
      expect(init?.method ?? 'GET').toBe('GET');
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer t');
      return urls.length === 1
        ? json({ total: 501, events: ids(0, 500) })
        : json({ total: 502, events: ids(499, 2) });
    });
    expect(urls.map((u) => new URL(u).searchParams.get('offset'))).toEqual([
      '0',
      '500',
    ]);
    expect(found).toHaveLength(501);
  });

  it('실패한 이유를 가른다', async () => {
    const code = (doFetch: (url: string) => Promise<Response>) =>
      readHandoffs(connection, doFetch).then(
        () => null,
        (e) => e.code,
      );
    const down = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await code(down)).toBe('unreachable');
    expect(
      await code(async (url) => (url.endsWith('/health') ? json({}) : down())),
    ).toBe('origin');
    expect(await code(async () => json({}, 401))).toBe('unauthorized');
    expect(await code(async () => json({}, 429))).toBe('rate_limited');
    expect(await code(async () => json({}, 500))).toBe('server');
    expect(await code(async () => new Response('<html>'))).toBe('not_pinproof');
  });
});
