import { describe, expect, it } from 'vitest';
import {
  buildHandoffEvent,
  buildUndoneEvent,
  buildVerdictEvent,
  checkConnection,
  enqueue,
  expectedOf,
  flushQueue,
  isInsecureHost,
  isoWithOffset,
  MAX_QUEUE,
  normalizeHost,
  pendingRejectionOf,
  readQueue,
  type CollectEvent,
  type CollectSettings,
  type HandoffEvent,
  type KeyValueStore,
  VERDICT_SCHEMA,
} from '../lib/collect';
import { rejectedText } from '../lib/review';
import type { Item } from '../lib/types';

const UID = 'mxvr6cns-b3lmlx';
const INSTALL = '11111111-2222-4333-8444-555555555555';

const item = (
  over: Partial<Item['evidence']> = {},
  app = 'http://localhost:3000',
): Item => ({
  id: 7,
  app,
  category: '데이터',
  status: '대기',
  created: '2026-12-20T10:00',
  evidence: {
    uid: UID,
    kind: 'element',
    url: `${app}/orders?id=42`,
    route: '/orders',
    capturedAt: 1,
    viewportWidth: 1280,
    note: '합계가 목록과 안 맞음\n기대: 삭제한 행은 합계에서 빠짐\n지금은 더해짐\n\n로컬 기준으로만',
    selector: '#total',
    tag: 'SPAN',
    text: '합계 12,400원',
    html: '<span id="total">합계 12,400원</span>',
    style: {
      width: 90,
      height: 21,
      css: { 'font-size': '14px' },
      parent: { tag: 'div', css: { display: 'flex' } },
    },
    component: {
      framework: 'react',
      chain: ['Total'],
      source: 'src/Total.tsx:12',
    },
    screenshot: 'data:image/png;base64,AAAA',
    ...over,
  },
});

const memoryStore = (): KeyValueStore & { data: Record<string, unknown> } => {
  const data: Record<string, unknown> = {};
  return {
    data,
    async get(key) {
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
  };
};

const settings: CollectSettings = {
  host: 'http://10.0.0.5:8787',
  token: 't'.repeat(30),
  enabled: true,
  installId: INSTALL,
};

describe('넘길 때 만드는 사건', () => {
  it('결정 문서의 보내는 필드만 담는다', () => {
    const ev = buildHandoffEvent({
      item: item(),
      text: '',
      via: 'background',
      installId: INSTALL,
      agent: 'claude',
      id: 'e1',
      now: new Date(Date.UTC(2026, 11, 20, 1, 42)),
    });
    expect(ev).toMatchObject({
      id: 'e1',
      type: 'handoff',
      uid: UID,
      installId: INSTALL,
      memo: item().evidence.note,
      expected: '삭제한 행은 합계에서 빠짐\n지금은 더해짐',
      kind: 'element',
      target: { text: '합계 12,400원', tag: 'span' },
      category: '데이터',
      env: 'local',
      via: 'background',
      agent: 'claude',
    });
    const sent = JSON.stringify(ev);
    for (const leaked of [
      'orders',
      '/orders?id=42',
      'localhost:3000',
      '#total',
      '<span',
      'src/Total.tsx',
      'base64',
    ])
      expect(sent).not.toContain(leaked);
    expect(Object.keys(ev).sort()).toEqual([
      'agent',
      'at',
      'category',
      'env',
      'expected',
      'id',
      'installId',
      'kind',
      'memo',
      'target',
      'type',
      'uid',
      'via',
    ]);
  });

  it('붙여넣기 항목은 붙인 자료를 보내지 않고, 복사로 넘기면 에이전트 이름이 없다', () => {
    const ev = buildHandoffEvent({
      item: item({
        kind: 'paste',
        pastedText: '비밀 로그',
        text: undefined,
        tag: undefined,
      }),
      text: '',
      via: 'copy',
      installId: INSTALL,
      agent: 'claude',
    });
    expect(ev.target).toBeUndefined();
    expect(ev.agent).toBeUndefined();
    expect(JSON.stringify(ev)).not.toContain('비밀 로그');
  });

  it('배포 주소에서 담은 항목은 deployed', () => {
    expect(
      buildHandoffEvent({
        item: item({}, 'https://intra.example.com'),
        text: '',
        via: 'copy',
        installId: INSTALL,
      }).env,
    ).toBe('deployed');
  });

  it('반려 뒤 다시 넘기면 앞선 반려 유형 · 메모를 함께 보낸다', () => {
    const text = rejectedText(
      '---\nstatus: 완료\n---\n본문\n\n## 처리 기록\n\n- 원인: 삭제 조건 누락\n',
      '다르게 바뀜',
      '이번엔 0원이 됨',
      '2026-12-20T11:00',
    );
    expect(pendingRejectionOf(text)).toEqual({
      type: 'changed-differently',
      memo: '이번엔 0원이 됨',
    });
    expect(
      buildHandoffEvent({
        item: item(),
        text,
        via: 'terminal',
        installId: INSTALL,
      }).previousRejection,
    ).toEqual({ type: 'changed-differently', memo: '이번엔 0원이 됨' });
  });

  it('반려 뒤 다시 처리한 기록이 있거나 반려가 없으면 보내지 않는다', () => {
    const rejected = rejectedText(
      '---\nstatus: 완료\n---\n본문\n\n## 처리 기록\n\n- 원인: x\n',
      '그대로임',
      '',
      '2026-12-20T11:00',
    );
    expect(pendingRejectionOf(rejected)).toEqual({ type: 'unchanged' });
    expect(
      pendingRejectionOf(`${rejected}\n### 재처리\n- 원인: y\n`),
    ).toBeNull();
    expect(pendingRejectionOf('---\n---\n본문\n')).toBeNull();
  });

  it('기대: 문단을 따로 읽는다', () => {
    expect(expectedOf('버튼이 잘림')).toBeUndefined();
    expect(expectedOf('잘림\n기대 : 한 줄 말줄임')).toBe('한 줄 말줄임');
    expect(expectedOf('기대：가운데 정렬\n그리고 굵게\n\n다른 문단')).toBe(
      '가운데 정렬\n그리고 굵게',
    );
  });

  it('시각은 시간대가 붙은 ISO 8601', () => {
    expect(isoWithOffset(new Date())).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/,
    );
  });
});

describe('서버 주소', () => {
  it('끝의 / 를 지우고 http(s) 만 받는다', () => {
    expect(normalizeHost(' http://10.0.0.5:8787/ ')).toBe(
      'http://10.0.0.5:8787',
    );
    expect(normalizeHost('pinproof.corp:8787')).toBe(
      'http://pinproof.corp:8787',
    );
    expect(normalizeHost('https://corp.example/pinproof/')).toBe(
      'https://corp.example/pinproof',
    );
    expect(normalizeHost('ftp://x')).toBeNull();
    expect(normalizeHost('http://u:p@x')).toBeNull();
    expect(normalizeHost('')).toBeNull();
  });

  it('내 컴퓨터가 아닌 http 는 암호화되지 않는 주소', () => {
    expect(isInsecureHost('http://10.0.0.5:8787')).toBe(true);
    expect(isInsecureHost('http://localhost:8787')).toBe(false);
    expect(isInsecureHost('https://corp.example')).toBe(false);
  });
});

describe('연결 확인', () => {
  const reply = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status });

  it('PINProof 서버이고 토큰이 맞으면 버전을 돌려준다', async () => {
    const calls: string[] = [];
    const r = await checkConnection(
      settings.host,
      settings.token,
      async (url, init) => {
        calls.push(`${init?.method ?? 'GET'} ${url}`);
        return url.endsWith('/health')
          ? reply(200, { ok: true, version: '0.1.0' })
          : reply(200, { accepted: 0, duplicate: 0, rejected: [] });
      },
    );
    expect(r).toEqual({ ok: true, version: '0.1.0' });
    expect(calls).toEqual([
      'GET http://10.0.0.5:8787/health',
      'POST http://10.0.0.5:8787/v1/events',
    ]);
  });

  it('토큰이 틀림 · 다른 서버 · 닿지 않음을 나눈다', async () => {
    expect(
      await checkConnection('h', 't', async (url) =>
        url.endsWith('/health')
          ? reply(200, { ok: true, version: '1' })
          : reply(401),
      ),
    ).toEqual({ ok: false, error: 'unauthorized' });
    expect(
      await checkConnection('h', 't', async () => reply(200, { hello: 1 })),
    ).toEqual({ ok: false, error: 'not_pinproof' });
    expect(
      await checkConnection('h', 't', async () => {
        throw new TypeError('Failed to fetch');
      }),
    ).toEqual({ ok: false, error: 'unreachable' });
  });
});

describe('대기열', () => {
  const ev = (n: number): HandoffEvent => ({
    ...buildHandoffEvent({
      item: item(),
      text: '',
      via: 'copy',
      installId: INSTALL,
    }),
    id: `e${n}`,
  });

  it('보내면 지우고, 서버가 꺼졌으면 남겨 두었다가 다시 보낸다', async () => {
    const store = memoryStore();
    await enqueue([ev(1), ev(2)], store);
    let down = true;
    const sent: string[][] = [];
    const doFetch = async (_url: string, init?: RequestInit) => {
      if (down) throw new TypeError('Failed to fetch');
      sent.push(
        (
          JSON.parse(String(init?.body)) as { events: HandoffEvent[] }
        ).events.map((e) => e.id),
      );
      return new Response('{}', { status: 200 });
    };
    let q = await flushQueue(settings, store, doFetch);
    expect(q.events.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(q.error).toBe('unreachable');
    down = false;
    q = await flushQueue(settings, store, doFetch);
    expect(q.events).toEqual([]);
    expect(q.error).toBeUndefined();
    expect(sent).toEqual([['e1', 'e2']]);
  });

  it('끄거나 미연결이면 보내지 않는다', async () => {
    const store = memoryStore();
    await enqueue([ev(1)], store);
    let called = false;
    const doFetch = async () => {
      called = true;
      return new Response('{}');
    };
    await flushQueue({ ...settings, enabled: false }, store, doFetch);
    await flushQueue({ ...settings, host: '' }, store, doFetch);
    expect(called).toBe(false);
    expect((await readQueue(store)).events).toHaveLength(1);
  });

  it('토큰이 틀리면 멈추고, 묶음이 너무 크면 나눠 보낸다', async () => {
    const store = memoryStore();
    await enqueue([ev(1), ev(2), ev(3), ev(4)], store);
    expect(
      (
        await flushQueue(
          settings,
          store,
          async () => new Response('', { status: 401 }),
        )
      ).error,
    ).toBe('unauthorized');
    const sizes: number[] = [];
    const q = await flushQueue(settings, store, async (_u, init) => {
      const n = (JSON.parse(String(init?.body)) as { events: unknown[] }).events
        .length;
      sizes.push(n);
      return new Response('{}', { status: n > 2 ? 413 : 200 });
    });
    expect(q.events).toEqual([]);
    expect(sizes).toEqual([4, 2, 2]);
  });

  it('서버가 받지 않은 사건은 대기열에서 지우고 수를 남긴다', async () => {
    const store = memoryStore();
    await enqueue([ev(1), ev(2)], store);
    const q = await flushQueue(
      settings,
      store,
      async () =>
        new Response(
          JSON.stringify({
            accepted: 1,
            duplicate: 0,
            rejected: [{ index: 1, reason: 'invalid_uid' }],
          }),
          { status: 200 },
        ),
    );
    expect(q.events).toEqual([]);
    expect(q.refused).toBe(1);
  });

  it('넘치면 오래된 것부터 버린다', async () => {
    const store = memoryStore();
    await enqueue(
      Array.from({ length: MAX_QUEUE }, (_, i) => ev(i)),
      store,
    );
    const q = await enqueue([ev(MAX_QUEUE)], store);
    expect(q.events).toHaveLength(MAX_QUEUE);
    expect(q.events[0].id).toBe('e1');
    expect(q.events.at(-1)?.id).toBe(`e${MAX_QUEUE}`);
  });
});

describe('검수 판정', () => {
  const handed = (id: string): CollectEvent => ({
    ...buildHandoffEvent({
      item: item(),
      text: '',
      via: 'copy',
      installId: INSTALL,
    }),
    id,
  });
  const judged = (id: string) =>
    buildVerdictEvent({ uid: UID, installId: INSTALL, id });
  /** schema 버전의 서버. sent 에 받은 사건 id 를 요청마다 남긴다 */
  const server =
    (schema: () => number | undefined, sent: string[][]) =>
    async (url: string, init?: RequestInit) => {
      if (url.endsWith('/health'))
        return new Response(
          JSON.stringify({ ok: true, version: '0', schema: schema() }),
        );
      sent.push(
        (
          JSON.parse(String(init?.body)) as { events: CollectEvent[] }
        ).events.map((e) => e.id),
      );
      return new Response('{}', { status: 200 });
    };

  it('결과와 반려 이유만 담는다', () => {
    expect(judged('v1')).toEqual({
      id: 'v1',
      type: 'verdict',
      uid: UID,
      installId: INSTALL,
      at: expect.any(String),
      result: 'approved',
    });
    expect(
      buildVerdictEvent({
        uid: UID,
        installId: INSTALL,
        rejected: { type: '다르게 바뀜', memo: '색만 바뀜' },
      }),
    ).toMatchObject({
      result: 'rejected',
      rejection: { type: 'changed-differently', memo: '색만 바뀜' },
    });
    expect(
      buildVerdictEvent({
        uid: UID,
        installId: INSTALL,
        rejected: { type: '그대로임', memo: '' },
      }).rejection,
    ).toEqual({ type: 'unchanged' });
    expect(
      buildVerdictEvent({ uid: UID, installId: INSTALL, cause: '여백 누락' }),
    ).toMatchObject({ result: 'approved', cause: '여백 누락' });
    const rules = [{ name: 'fit-width', version: 2 }];
    expect(
      buildVerdictEvent({ uid: UID, installId: INSTALL, rules }).rules,
    ).toEqual(rules);
    expect(
      buildVerdictEvent({ uid: UID, installId: INSTALL, rules: [] }).rules,
    ).toEqual([]);
    expect(buildUndoneEvent({ id: 'v1', uid: UID }, INSTALL)).toMatchObject({
      type: 'verdict_undone',
      uid: UID,
      verdictId: 'v1',
    });
  });

  it('옛 서버면 넘김만 보내고 판정은 남겨 두었다가, 새 서버가 되면 보낸다', async () => {
    const store = memoryStore();
    await enqueue([handed('h1'), judged('v1'), handed('h2')], store);
    let schema: number | undefined = VERDICT_SCHEMA - 1;
    const sent: string[][] = [];
    const doFetch = server(() => schema, sent);
    let q = await flushQueue(settings, store, doFetch);
    expect(sent).toEqual([['h1', 'h2']]);
    expect(q.events.map((e) => e.id)).toEqual(['v1']);
    expect(q.error).toBe('outdated');
    schema = VERDICT_SCHEMA;
    q = await flushQueue(settings, store, doFetch);
    expect(sent).toEqual([['h1', 'h2'], ['v1']]);
    expect(q.events).toEqual([]);
    expect(q.error).toBeUndefined();
  });

  it('보내는 동안 들어온 판정도 새 서버면 이어서 보낸다', async () => {
    const store = memoryStore();
    await enqueue([handed('h1')], store);
    const sent: string[][] = [];
    const reply = server(() => VERDICT_SCHEMA, sent);
    const q = await flushQueue(settings, store, async (url, init) => {
      if (!sent.length && !url.endsWith('/health'))
        await enqueue([judged('v1')], store);
      return reply(url, init);
    });
    expect(sent).toEqual([['h1'], ['v1']]);
    expect(q.events).toEqual([]);
  });

  it('서버가 꺼졌으면 판정을 남겨 둔다', async () => {
    const store = memoryStore();
    await enqueue([judged('v1')], store);
    const q = await flushQueue(settings, store, async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(q.events).toHaveLength(1);
    expect(q.error).toBe('unreachable');
  });
});
