import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildHandoffEvent,
  buildUndoneEvent,
  buildVerdictEvent,
  checkConnection,
  clearQueue,
  EMPTY_SETTINGS,
  enqueue,
  flushQueue,
  normalizeHost,
  QUEUE_KEY,
  readQueue,
  readSettings,
  SETTINGS_KEY,
  writeSettings,
  type CollectError,
  type CollectEvent,
  type CollectQueue,
  type CollectSettings,
  type CollectVia,
} from '@/lib/collect';
import type { RejectType, SentRule } from '@/lib/review';
import type { Item } from '@/lib/types';

/** 패널이 열려 있는 동안 보내지 못한 사건을 다시 보내는 주기 */
const RETRY_MS = 60_000;

export type ConnectError =
  | 'invalid_host'
  | 'missing_token'
  | 'unreachable'
  | 'not_pinproof'
  | 'unauthorized'
  | 'server';

export const CONNECT_ERROR_TEXT: Record<ConnectError, string> = {
  invalid_host: 'http:// 또는 https:// 로 시작하는 서버 주소를 넣어 주세요.',
  missing_token: '토큰을 넣어 주세요.',
  unreachable: '서버에 닿지 않습니다. 주소와 서버가 켜져 있는지 확인해 주세요.',
  not_pinproof: '이 주소는 PINProof 서버가 아닙니다.',
  unauthorized: '토큰이 맞지 않습니다.',
  server: '서버가 요청을 처리하지 못했습니다.',
};

export const QUEUE_ERROR_TEXT: Record<CollectError, string> = {
  unauthorized: '토큰이 맞지 않아 보내지 못했습니다',
  unreachable: '서버에 닿지 않아 보내지 못했습니다',
  server: '서버 오류로 보내지 못했습니다',
  rate_limited: '서버가 바빠 잠시 뒤 다시 보냅니다',
  outdated: '서버를 새 버전으로 바꾸면 검수 결과를 보냅니다',
};

/**
 * PINProof 서버 연결과 넘김 · 검수 판정 전송(docs/decisions/collection.md).
 * 연결 · 설정 · 대기열은 chrome.storage.local 에 두어 패널을 다시 열어도 이어진다.
 */
export function useCollect() {
  const [settings, setSettings] = useState<CollectSettings>(EMPTY_SETTINGS);
  const [queue, setQueue] = useState<CollectQueue>({ events: [] });
  const [checking, setChecking] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const flush = useCallback(async () => {
    const s = settingsRef.current;
    if (!s.host || !s.enabled) return;
    setQueue(await flushQueue(s));
  }, []);

  // 처음 읽고, 다른 패널(창)에서 바꾼 것도 따라간다
  useEffect(() => {
    let alive = true;
    void Promise.all([readSettings(), readQueue()]).then(([s, q]) => {
      if (!alive) return;
      settingsRef.current = s;
      setSettings(s);
      setQueue(q);
      if (s.host && s.enabled && q.events.length) void flush();
    });
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (SETTINGS_KEY in changes)
        setSettings({
          ...EMPTY_SETTINGS,
          ...(changes[SETTINGS_KEY].newValue as Partial<CollectSettings>),
        });
      if (QUEUE_KEY in changes)
        setQueue({
          events: [],
          ...(changes[QUEUE_KEY].newValue as CollectQueue | undefined),
        });
    };
    chrome.storage.local.onChanged.addListener(onChanged);
    return () => {
      alive = false;
      chrome.storage.local.onChanged.removeListener(onChanged);
    };
  }, [flush]);

  // 보내지 못한 사건이 있으면 주기적으로 다시
  const pending = queue.events.length;
  useEffect(() => {
    if (!pending || !settings.host || !settings.enabled) return;
    const timer = setInterval(() => void flush(), RETRY_MS);
    return () => clearInterval(timer);
  }, [pending, settings.host, settings.enabled, flush]);

  /** 주소와 토큰을 확인하고 연결한다. 처음 연결이면 설치 id 를 만든다 */
  const connect = useCallback(
    async (
      hostInput: string,
      tokenInput: string,
    ): Promise<ConnectError | null> => {
      const host = normalizeHost(hostInput);
      if (!host) return 'invalid_host';
      const token = tokenInput.trim();
      if (!token) return 'missing_token';
      setChecking(true);
      try {
        const r = await checkConnection(host, token);
        if (!r.ok) return r.error;
        const next: CollectSettings = {
          host,
          token,
          enabled: true,
          installId: settingsRef.current.installId || crypto.randomUUID(),
        };
        await writeSettings(next);
        settingsRef.current = next;
        setSettings(next);
        return null;
      } finally {
        setChecking(false);
      }
    },
    [],
  );

  /** 연결을 끊는다. 보내지 못한 사건도 버린다(설치 id 는 남겨 다시 연결해도 같은 설치로 보인다) */
  const disconnect = useCallback(async () => {
    const next: CollectSettings = {
      ...EMPTY_SETTINGS,
      installId: settingsRef.current.installId,
    };
    await writeSettings(next);
    await clearQueue();
    settingsRef.current = next;
    setSettings(next);
    setQueue({ events: [] });
  }, []);

  /** 연결은 두고 보내기만 켜고 끈다. 끄면 그 뒤로 넘긴 항목은 쌓지도 않는다 */
  const setEnabled = useCallback(
    async (enabled: boolean) => {
      const next = { ...settingsRef.current, enabled };
      await writeSettings(next);
      settingsRef.current = next;
      setSettings(next);
      if (enabled) void flush();
    },
    [flush],
  );

  /** 사건을 쌓고 보낸다. 실패해도 넘기기 · 검수에 영향을 주지 않도록 오류를 밖으로 던지지 않는다 */
  const push = useCallback(
    async (events: CollectEvent[]) => {
      try {
        setQueue(await enqueue(events));
        await flush();
      } catch {
        // 다음 주기에 다시 보낸다
      }
    },
    [flush],
  );

  /** 넘긴 항목들을 사건으로 보낸다. 미연결 · 꺼짐이면 아무것도 하지 않는다 */
  const record = useCallback(
    async (
      entries: { item: Item; text: string }[],
      via: CollectVia,
      agent?: string,
    ) => {
      const s = settingsRef.current;
      if (!s.host || !s.enabled || !s.installId || !entries.length) return;
      await push(
        entries.map(({ item, text }) =>
          buildHandoffEvent({ item, text, via, installId: s.installId, agent }),
        ),
      );
    },
    [push],
  );

  /** 검수 판정을 보내고, 되돌릴 때 쓸 사건 id 를 돌려준다. 미연결 · 꺼짐이거나 uid 가 없는 옛 항목이면 null */
  const recordVerdict = useCallback(
    (
      uid: string,
      record: { cause?: string; rules?: SentRule[] },
      rejected?: { type: RejectType; memo?: string },
    ): string | null => {
      const s = settingsRef.current;
      if (!s.host || !s.enabled || !s.installId || !uid) return null;
      const event = buildVerdictEvent({
        uid,
        installId: s.installId,
        ...record,
        rejected,
      });
      void push([event]);
      return event.id;
    },
    [push],
  );

  /** 보낸 판정을 되돌렸다고 알린다 */
  const recordUndone = useCallback(
    (verdict: { id: string; uid: string }) => {
      const s = settingsRef.current;
      if (s.host && s.enabled && s.installId)
        void push([buildUndoneEvent(verdict, s.installId)]);
    },
    [push],
  );

  /** 연결할 때 넣은 토큰을 복사한다(Archive · MCP 에 다시 넣을 때). 값은 화면에 내보이지 않는다 */
  const copyToken = useCallback(
    () => navigator.clipboard.writeText(settingsRef.current.token),
    [],
  );

  return {
    host: settings.host,
    enabled: settings.enabled,
    connected: Boolean(settings.host),
    checking,
    queued: queue.events.length,
    queueError: queue.error,
    sentAt: queue.sentAt,
    refused: queue.refused ?? 0,
    connect,
    disconnect,
    setEnabled,
    copyToken,
    flush,
    record,
    recordVerdict,
    recordUndone,
  };
}

export type CollectModel = ReturnType<typeof useCollect>;
