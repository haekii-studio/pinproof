import { BugRecord, Evidence, Item, ItemEditField, normalizeCategory, PendingItemSave } from './types';

// 기본 카테고리의 예전 이름으로 저장된 값은 읽을 때 지금 이름으로 맞춘다
const withCategory = <T extends { category: string }>(value: T): T =>
  normalizeCategory(value.category) === value.category ? value : { ...value, category: normalizeCategory(value.category) };
const itemOf = (item: Item | undefined) => (item ? withCategory(item) : item);
const saveOf = <T extends PendingItemSave | undefined>(save: T): T => (save ? { ...save, item: withCategory(save.item) } : save);

/**
 * 익스텐션 origin의 IndexedDB.
 * - handles: 앱 origin → 프로젝트 폴더 핸들
 * - records: 기록 건 모델 캐시(md를 다시 생성하기 위한 원본). 키 = `${origin}#${id}`
 * - inbox: 카테고리 없이 브라우저에만 있던 옛 증거. 키 = uid, origin 필드로 앱 구분
 * - state: 앱별 작성 중인 건 id, 지금 담을 카테고리 등
 * - items: 항목 편집용 원본(md 를 다시 쓰기 위한 것). 키 = `${origin}#${id}`
 */
const DB_NAME = 'pinproof';
const VERSION = 2;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['handles', 'records', 'inbox', 'state', 'items']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const get = <T>(store: string, key: string) => tx<T | undefined>(store, 'readonly', (s) => s.get(key));
const put = (store: string, key: string, value: unknown) => tx(store, 'readwrite', (s) => s.put(value, key));
const del = (store: string, key: string) => tx(store, 'readwrite', (s) => s.delete(key));

export const getHandle = (origin: string) => get<FileSystemDirectoryHandle>('handles', origin);
export const setHandle = (origin: string, h: FileSystemDirectoryHandle) => put('handles', origin, h);
export const removeHandle = (origin: string) => del('handles', origin);

export const getRecordModel = (origin: string, id: number) => get<BugRecord>('records', `${origin}#${id}`);
export const setRecordModel = (origin: string, r: BugRecord) => put('records', `${origin}#${r.id}`, r);
export const deleteRecordModel = (origin: string, id: number) => del('records', `${origin}#${id}`);

export const getDraftId = (origin: string) => get<number>('state', `draft:${origin}`);
export const setDraftId = (origin: string, id: number | null) =>
  id === null ? del('state', `draft:${origin}`) : put('state', `draft:${origin}`, id);

interface InboxItem {
  origin: string;
  evidence: Evidence;
}

export async function listInbox(origin: string): Promise<Evidence[]> {
  const all = await tx<InboxItem[]>('inbox', 'readonly', (s) => s.getAll() as IDBRequest<InboxItem[]>);
  return all
    .filter((i) => i.origin === origin)
    .map((i) => i.evidence)
    .sort((a, b) => a.capturedAt - b.capturedAt);
}
export const addInbox = (origin: string, e: Evidence) => put('inbox', e.uid, { origin, evidence: e } satisfies InboxItem);
export const removeInbox = (uid: string) => del('inbox', uid);

export const getItemModel = async (origin: string, id: number) => itemOf(await get<Item>('items', `${origin}#${id}`));
export const setItemModel = (origin: string, item: Item) => put('items', `${origin}#${item.id}`, item);
export const deleteItemModel = (origin: string, id: number) => del('items', `${origin}#${id}`);

/** 이 앱(origin)의 항목 편집용 원본 전부 */
export async function listItemModels(origin: string): Promise<Item[]> {
  const all = await tx<Item[]>('items', 'readonly', (s) => s.getAll() as IDBRequest<Item[]>);
  return all.filter((i) => i.app === origin).map(withCategory);
}

export const listAllItemModels = async () => (await tx<Item[]>('items', 'readonly', (s) => s.getAll() as IDBRequest<Item[]>)).map(withCategory);
export const getPendingSave = async (uid: string) => saveOf(await get<PendingItemSave>('state', `save:${uid}`));
export async function setPendingSave(save: PendingItemSave): Promise<PendingItemSave> {
  const next = { ...save, revision: crypto.randomUUID() };
  await put('state', `save:${save.item.evidence.uid}`, next);
  return next;
}
export async function queuePendingSave(item: Item, folder: FileSystemDirectoryHandle, create: boolean, fields: ItemEditField[], revision: string): Promise<PendingItemSave> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['state', 'items'], 'readwrite');
    const state = transaction.objectStore('state');
    const key = `save:${item.evidence.uid}`;
    const request = state.get(key);
    let next: PendingItemSave;
    request.onsuccess = () => {
      const previous = request.result as PendingItemSave | undefined;
      const merged = previous ? {
        ...item,
        category: fields.includes('category') ? item.category : previous.item.category,
        sent: fields.includes('sent') ? item.sent : previous.item.sent,
        evidence: { ...item.evidence, note: fields.includes('note') ? item.evidence.note : previous.item.evidence.note },
      } : item;
      // 실패한 적이 있으면 성공할 때까지 이유를 남긴다. 지우면 다시 고칠 때마다 저장 대기 상자가 사라졌다 나타난다
      next = { kind: 'item-save', revision, item: merged, folder, create: previous?.create ?? create, fields: [...new Set([...(previous?.fields ?? []), ...fields])], error: previous?.error };
      state.put(next, key);
      if (!next.create) transaction.objectStore('items').put(merged, `${merged.app}#${merged.id}`);
    };
    transaction.oncomplete = () => resolve(next);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
export async function settlePendingSave(save: PendingItemSave, result: { item: Item } | { error: string }): Promise<boolean> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['state', 'items'], 'readwrite');
    const state = transaction.objectStore('state');
    const key = `save:${save.item.evidence.uid}`;
    const request = state.get(key);
    let settled = false;
    request.onsuccess = () => {
      const current = request.result as PendingItemSave | undefined;
      if (!current || current.revision !== save.revision) return;
      settled = true;
      if ('error' in result) state.put({ ...current, error: result.error }, key);
      else {
        transaction.objectStore('items').put(result.item, `${result.item.app}#${result.item.id}`);
        state.delete(key);
      }
    };
    transaction.oncomplete = () => resolve(settled);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
export const removePendingSave = (uid: string) => del('state', `save:${uid}`);
export async function listPendingSaves(folder: FileSystemDirectoryHandle): Promise<PendingItemSave[]> {
  const all = await tx<unknown[]>('state', 'readonly', (s) => s.getAll());
  const saves = all.filter((value): value is PendingItemSave => !!value && typeof value === 'object' && 'kind' in value && value.kind === 'item-save');
  const matching = await Promise.all(saves.map(async (save) => (await folder.isSameEntry(save.folder)) ? save : null));
  return matching.filter((save): save is PendingItemSave => save !== null).map(saveOf);
}

/** 반려한 항목의 저장 대기에서 넘김 시각을 뺀다. 남겨 두면 다시 저장할 때 지운 넘김 표시가 살아난다 */
export async function dropPendingSent(folder: FileSystemDirectoryHandle, id: number): Promise<void> {
  for (const save of await listPendingSaves(folder)) {
    if (save.item.id !== id || !save.fields?.includes('sent')) continue;
    const fields = save.fields.filter((field) => field !== 'sent');
    if (fields.length || save.create) await setPendingSave({ ...save, fields });
    else await removePendingSave(save.item.evidence.uid);
  }
}

/**
 * 검수용으로 다시 찍은 결과 한 건. key 는 찍을 때의 항목 상태(uid + 처리 기록)로, 지금 파일과 다르면 지난 회차의 결과다.
 * same: 변화 없음, check: 직접 확인 필요(reason), changed: 바뀜
 */
export interface ReviewShot {
  key: string;
  state: 'same' | 'check' | 'changed';
  reason?: string;
  /** 다시 찍을 때의 화면 폭 */
  width?: number;
  /** text 전용: 지금 글자 */
  text?: string;
  /** 담은 주소와 다른 주소(고친 코드를 띄운 서버)에서 찍었으면 그 origin */
  at?: string;
  /** 처리 기록의 수정 위치(브랜치 · 워크트리) */
  place?: string;
}

/** 앱별 검수 촬영 결과(항목 번호 → 결과). 한 건을 찍을 때마다 쓰므로, 찍다가 멈추면 남은 항목부터 이을 수 있다 */
export type ReviewShots = Record<number, ReviewShot>;
export const getReviewShots = async (origin: string) => (await get<ReviewShots>('state', `review:${origin}`)) ?? {};
export const setReviewShots = (origin: string, shots: ReviewShots) => put('state', `review:${origin}`, shots);

/** 앱별 "지금 담을 카테고리" */
export const getCurrentCategory = async (origin: string) => {
  const category = await get<string>('state', `cat:${origin}`);
  return category === undefined ? category : normalizeCategory(category);
};
export const setCurrentCategory = (origin: string, category: string) => put('state', `cat:${origin}`, category);
