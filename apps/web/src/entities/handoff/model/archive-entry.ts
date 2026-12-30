import type { ArchiveItemDetail, RecordRound } from '@pinproof/shared';
import type { Handoff } from '../api/pinproof-server';

/** 목록 한 줄. 로컬 항목 md 와 서버에 쌓인 넘김을 uid 로 이은 것 */
export interface ArchiveEntry extends ArchiveItemDetail {
  /** 연결한 폴더에 md 가 있는지. 없으면 서버에만 있어 읽기만 된다 */
  local: boolean;
  /** 서버에 쌓인 넘김. 오래된 것부터 */
  handoffs: Handoff[];
}

/** 처리할 때마다의 규칙과 검수 결과. 로컬 항목은 연결하기 전 것까지 있는 처리 기록으로, 서버에만 있는 항목은 판정으로 안다 */
export function entryRounds(entry: ArchiveEntry): RecordRound[] {
  if (entry.local) return entry.rounds ?? [];
  return entry.handoffs.flatMap(({ verdict }) =>
    verdict
      ? [
          {
            at: verdict.at,
            rules: verdict.rules ?? undefined,
            verdict: verdict.result,
          },
        ]
      : [],
  );
}

export const NO_CATEGORY = '카테고리 없음';

const timeOf = (iso: string) => Date.parse(iso) || 0;

/**
 * 로컬 항목과 서버의 넘김을 합쳐 새것부터 돌려준다.
 * uid 가 같으면 한 줄이고, 서버에만 있는 항목은 모르는 값(프로젝트 · 상태 · 주소)을 채우지 않는다.
 */
export function mergeHandoffs(
  items: ArchiveItemDetail[],
  handoffs: Handoff[],
): ArchiveEntry[] {
  const byUid = new Map<string, Handoff[]>();
  for (const handoff of handoffs) {
    const list = byUid.get(handoff.uid);
    if (list) list.push(handoff);
    else byUid.set(handoff.uid, [handoff]);
  }
  for (const list of byUid.values())
    list.sort((a, b) => timeOf(a.at) - timeOf(b.at));

  const localUids = new Set<string>();
  const entries = items.map((item): ArchiveEntry => {
    const uid = item.uid?.toLowerCase();
    if (uid) localUids.add(uid);
    return { ...item, local: true, handoffs: (uid && byUid.get(uid)) || [] };
  });
  for (const [uid, list] of byUid)
    if (!localUids.has(uid)) entries.push(serverOnly(uid, list));

  return entries.sort(
    (a, b) => timeOf(b.created) - timeOf(a.created) || b.id - a.id,
  );
}

function serverOnly(uid: string, handoffs: Handoff[]): ArchiveEntry {
  const last = handoffs[handoffs.length - 1];
  return {
    local: false,
    handoffs,
    uid,
    id: 0,
    category: last.category ?? NO_CATEGORY,
    status: '대기',
    created: handoffs[0].at,
    kind: last.kind,
    env: last.env ?? undefined,
    note: last.memo,
    fileName: '',
    archived: false,
    hasResult: false,
    projectId: '',
    projectName: '',
    evidenceMarkdown: '',
    rawMarkdown: '',
    touchedFiles: [],
  };
}
