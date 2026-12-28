import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { SERVED_HOST } from '@/shared/config/served-host';
import {
  ServerError,
  readHandoffs,
  type Handoff,
  type ServerConnection,
  type ServerErrorCode,
} from '../api/pinproof-server';

/** 연결한 서버의 주소와 토큰. 연결을 끊으면 지운다 */
const STORAGE_KEY = 'pinproof.archive.server';
const QUERY_KEY = 'pinproof-server-handoffs';
/** 화면을 켜 둔 동안 새로 쌓인 넘김을 다시 읽는 주기. 보이지 않는 탭에서는 멈춘다 */
const REFRESH_MS = 30_000;
const NO_HANDOFFS: Handoff[] = [];

function readConnection(): ServerConnection | null {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as Partial<ServerConnection> | null;
    return typeof saved?.host === 'string' && typeof saved.token === 'string'
      ? { host: SERVED_HOST ?? saved.host, token: saved.token }
      : null;
  } catch {
    return null;
  }
}

export function useServerHandoffs() {
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState(readConnection);

  const query = useQuery({
    queryKey: [QUERY_KEY, connection?.host],
    enabled: connection !== null,
    queryFn: () => readHandoffs(connection!),
    // 내 컴퓨터의 서버는 인터넷이 끊겨도 읽을 수 있고, 실패한 이유는 바로 보여 준다
    networkMode: 'always',
    retry: false,
    refetchInterval: REFRESH_MS,
  });

  /** 읽어 본 뒤에만 저장한다. 실패하면 이유를 돌려준다 */
  const connect = useCallback(
    async (next: ServerConnection): Promise<ServerErrorCode | null> => {
      try {
        const handoffs = await readHandoffs(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        queryClient.setQueryData([QUERY_KEY, next.host], handoffs);
        setConnection(next);
        return null;
      } catch (err) {
        return err instanceof ServerError ? err.code : 'server';
      }
    },
    [queryClient],
  );

  const disconnect = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setConnection(null);
    queryClient.removeQueries({ queryKey: [QUERY_KEY] });
  }, [queryClient]);

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY] }),
    [queryClient],
  );

  return {
    host: connection?.host ?? null,
    handoffs: (connection && query.data) || NO_HANDOFFS,
    isLoading: query.isLoading,
    /** 한 번이라도 읽어 보여 줄 값이 있는지 */
    isRead: query.data !== undefined,
    error:
      !connection || !query.error
        ? null
        : query.error instanceof ServerError
          ? query.error.code
          : 'server',
    connect,
    disconnect,
    refresh,
  } as const;
}
