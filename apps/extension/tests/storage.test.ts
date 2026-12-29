import { describe, expect, it } from 'vitest';
import {
  changeItem,
  deleteItem,
  listItems,
  moveItem,
  readItemFiles,
  renameItemCategory,
  undoItemChange,
  writeItem,
} from '../lib/fs';
import { appendResult, withField, withStatus } from '../lib/markdown';
import type { Item } from '../lib/types';

class Directory {
  kind = 'directory';
  children = new Map<string, Directory | StoredFile>();
  constructor(public name = 'project') {}
  async getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<Directory> {
    let entry = this.children.get(name);
    if (!entry && options?.create)
      this.children.set(name, (entry = new Directory(name)));
    if (!(entry instanceof Directory))
      throw new DOMException('Missing directory', 'NotFoundError');
    return entry;
  }
  async getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<StoredFile> {
    let entry = this.children.get(name);
    if (!entry && options?.create)
      this.children.set(name, (entry = new StoredFile()));
    if (!(entry instanceof StoredFile))
      throw new DOMException('Missing file', 'NotFoundError');
    return entry;
  }
  async *entries() {
    yield* this.children.entries();
  }
  async removeEntry(name: string) {
    this.children.delete(name);
  }
  handle() {
    return this as unknown as FileSystemDirectoryHandle;
  }
}
class StoredFile {
  kind = 'file';
  text = '';
  async getFile() {
    return new Blob([this.text]);
  }
  async createWritable() {
    let next = '';
    return {
      write: async (value: string | Blob) => {
        next = typeof value === 'string' ? value : await value.text();
      },
      close: async () => {
        this.text = next;
      },
    };
  }
}
const item = (id: number, app = 'http://localhost:3000'): Item => ({
  id,
  app,
  category: 'Old',
  status: '대기',
  created: '2026-10-31T12:00',
  evidence: {
    uid: `uid-${id}`,
    kind: 'element',
    url: `${app}/page`,
    route: '/page',
    capturedAt: 1,
    viewportWidth: 1280,
    note: `note-${id}`,
    selector: '#target',
  },
});
const itemsDirectory = async (root: Directory) =>
  (await root.getDirectoryHandle('.pinproof')).getDirectoryHandle('items');

describe('item storage', () => {
  it('renames active and archived items across origins without restoring completed items or touching their results', async () => {
    const root = new Directory();
    await writeItem(root.handle(), item(1), true);
    await writeItem(root.handle(), item(2, 'http://localhost:4000'), true);
    const dir = await itemsDirectory(root);
    const file = await dir.getFileHandle('001.md');
    file.text =
      file.text.replace('status: 대기', 'status: 완료') +
      '\n## 처리 기록\nKept exactly.\n';
    await moveItem(root.handle(), 1, true);
    await renameItemCategory(root.handle(), 'Old', 'New $&');
    const items = await listItems(root.handle());
    expect(
      items.map(({ id, category, archived, status }) => ({
        id,
        category,
        archived,
        status,
      })),
    ).toEqual([
      { id: 1, category: 'New $&', archived: true, status: '완료' },
      { id: 2, category: 'New $&', archived: false, status: '대기' },
    ]);
    expect(dir.children.has('001.md')).toBe(false);
    const archived = await (
      await dir.getDirectoryHandle('archive')
    ).getFileHandle('001.md');
    expect(archived.text).toContain('\n## 처리 기록\nKept exactly.\n');
    expect(archived.text).toContain('# #001 · New $&');
  });

  it('updates an archived item in place and preserves its completed state', async () => {
    const root = new Directory();
    await writeItem(root.handle(), item(1), true);
    const dir = await itemsDirectory(root);
    const file = await dir.getFileHandle('001.md');
    file.text = file.text.replace('status: 대기', 'status: 완료');
    await moveItem(root.handle(), 1, true);
    await writeItem(root.handle(), {
      ...item(1),
      evidence: { ...item(1).evidence, note: 'updated' },
    });
    expect(await listItems(root.handle())).toMatchObject([
      { id: 1, status: '완료', archived: true, note: 'updated' },
    ]);
    expect(dir.children.has('001.md')).toBe(false);
  });

  it('refuses to recreate a deleted item when an old edit is retried', async () => {
    const root = new Directory();
    await expect(writeItem(root.handle(), item(1))).rejects.toThrow();
    expect(await listItems(root.handle())).toEqual([]);
  });

  it('refuses to overwrite an occupied number when retrying a new capture', async () => {
    const root = new Directory();
    await writeItem(root.handle(), item(1), true);
    await expect(
      writeItem(
        root.handle(),
        {
          ...item(1),
          evidence: {
            ...item(1).evidence,
            uid: 'other-capture',
            note: 'other capture',
          },
        },
        true,
      ),
    ).rejects.toThrow();
    expect(await listItems(root.handle())).toMatchObject([
      { id: 1, note: 'note-1' },
    ]);
  });

  it('reconciles a completed file after interruption without overwriting newer disk content', async () => {
    const root = new Directory();
    await writeItem(root.handle(), item(1), true);
    const dir = await itemsDirectory(root);
    const file = await dir.getFileHandle('001.md');
    file.text =
      file.text
        .replace('status: 대기', 'status: 완료')
        .replace('category: "Old"', 'category: "External"') +
      '\n## 처리 기록\nWork completed after save.\n';
    await moveItem(root.handle(), 1, true);
    const archived = await (
      await dir.getDirectoryHandle('archive')
    ).getFileHandle('001.md');
    const before = archived.text;
    const summary = await writeItem(root.handle(), item(1), true);
    expect(summary).toMatchObject({
      id: 1,
      category: 'External',
      status: '완료',
      archived: true,
    });
    expect(archived.text).toBe(before);
    expect(dir.children.has('001.md')).toBe(false);
  });

  it('retries a note edit without reverting a newer category or sent timestamp', async () => {
    const root = new Directory();
    await writeItem(root.handle(), item(1), true);
    const dir = await itemsDirectory(root);
    const file = await dir.getFileHandle('001.md');
    file.text =
      file.text
        .replace('category: "Old"', 'category: "External"')
        .replace('status: 대기', 'status: 완료\nsent: 2026-10-31T13:00') +
      '\n## 처리 기록\nRetained.\n';
    await moveItem(root.handle(), 1, true);
    const summary = await writeItem(
      root.handle(),
      { ...item(1), evidence: { ...item(1).evidence, note: 'retry note' } },
      false,
      ['note'],
    );
    expect(summary).toMatchObject({
      note: 'retry note',
      category: 'External',
      status: '완료',
      sent: '2026-10-31T13:00',
      archived: true,
    });
    const archived = await (
      await dir.getDirectoryHandle('archive')
    ).getFileHandle('001.md');
    expect(archived.text).toContain('## 처리 기록\nRetained.');
    expect(dir.children.has('001.md')).toBe(false);
  });
});

describe('검수 판정', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const done = async () => {
    const root = new Directory();
    await writeItem(
      root.handle(),
      {
        ...item(1),
        sent: '2026-11-01T09:00',
        evidence: { ...item(1).evidence, screenshot: png },
      },
      true,
    );
    const dir = await itemsDirectory(root);
    const file = await dir.getFileHandle('001.md');
    file.text = `${file.text.replace('status: 대기', 'status: 완료')}\n## 처리 기록\n- 원인: 여백\n`;
    // 예전 버전이 검수할 때 찍어 둔 수정 후 화면도 함께 옮긴다
    await (
      await dir.getDirectoryHandle('assets', { create: true })
    ).getFileHandle('001-after.png', { create: true });
    return { root, dir, file, seen: file.text };
  };
  const names = async (dir: Directory) =>
    [
      ...(
        await dir.getDirectoryHandle('assets', { create: true })
      ).children.keys(),
    ]
      .sort()
      .join(',');
  const archiveOf = (dir: Directory) =>
    dir.getDirectoryHandle('archive', { create: true });

  it('승인하면 시각을 남기고 그림과 함께 보관하고, 되돌리면 완료 상태의 검수 대기로 돌아온다', async () => {
    const { root, dir, seen } = await done();
    const change = await changeItem(
      root.handle(),
      1,
      seen,
      withField(seen, 'reviewed', '2026-11-02T10:00'),
      true,
    );
    const archive = await archiveOf(dir);
    expect(await listItems(root.handle())).toMatchObject([
      { id: 1, archived: true, status: '완료', reviewed: '2026-11-02T10:00' },
    ]);
    expect([await names(archive), await names(dir)]).toEqual([
      '001-after.png,001.png',
      '',
    ]);
    await undoItemChange(root.handle(), change);
    expect((await readItemFiles(root.handle(), 1))!.text).toBe(seen);
    expect([await names(archive), await names(dir)]).toEqual([
      '',
      '001-after.png,001.png',
    ]);
  });

  it('승인한 항목을 다시 써도 승인 시각이 남고, 보관함에서 되돌리면 지워진다', async () => {
    const { root, seen } = await done();
    await changeItem(
      root.handle(),
      1,
      seen,
      withField(seen, 'reviewed', '2026-11-02T10:00'),
      true,
    );
    await writeItem(
      root.handle(),
      { ...item(1), evidence: { ...item(1).evidence, note: '고친 메모' } },
      false,
      ['note'],
    );
    expect(await listItems(root.handle())).toMatchObject([
      { note: '고친 메모', reviewed: '2026-11-02T10:00', status: '완료' },
    ]);
    await moveItem(root.handle(), 1, false);
    const [back] = await listItems(root.handle());
    expect(back).toMatchObject({ archived: false, status: '대기' });
    expect(back.reviewed).toBeUndefined();
  });

  it('반려하면 처리 기록을 남긴 채 대기로 돌리고 넘김 표시를 지운다', async () => {
    const { root, seen } = await done();
    const next = appendResult(
      withField(withStatus(seen, '대기'), 'sent'),
      '- 반려 유형: 그대로임',
    );
    await changeItem(root.handle(), 1, seen, next, false);
    const [back] = await listItems(root.handle());
    expect(back).toMatchObject({
      archived: false,
      status: '대기',
      hasResult: true,
    });
    expect(back.sent).toBeUndefined();
    expect((await readItemFiles(root.handle(), 1))!.text).toMatch(
      /- 원인: 여백\n\n- 반려 유형: 그대로임\n$/,
    );
  });

  it('보여 준 뒤에 파일이 바뀌었으면 판정도 되돌리기도 쓰지 않는다', async () => {
    const { root, dir, file, seen } = await done();
    file.text += '- 추가 기록\n';
    await expect(
      changeItem(
        root.handle(),
        1,
        seen,
        withField(seen, 'reviewed', 'x'),
        true,
      ),
    ).rejects.toThrow('바뀌었습니다');
    expect(dir.children.has('001.md')).toBe(true);
    const change = await changeItem(
      root.handle(),
      1,
      file.text,
      withStatus(file.text, '대기'),
      false,
    );
    file.text += '- 재처리\n';
    await expect(undoItemChange(root.handle(), change)).rejects.toThrow(
      '되돌리지 않았습니다',
    );
    expect(file.text).toContain('- 재처리');
  });

  it('삭제하면 다시 찍은 화면도 지운다', async () => {
    const { root, dir } = await done();
    await deleteItem(root.handle(), 1, false);
    expect(await names(dir)).toBe('');
  });
});

describe('md 한 줄 고치기', () => {
  it('없던 값은 status 아래에 넣고, 본문과 처리 기록의 같은 이름은 건드리지 않는다', () => {
    const text =
      '---\r\nid: 1\r\nstatus: 완료\r\nsent: a\r\n---\r\n\r\nsent: 본문\r\n';
    expect(withField(text, 'reviewed', 't')).toBe(
      '---\r\nid: 1\r\nstatus: 완료\r\nreviewed: t\r\nsent: a\r\n---\r\n\r\nsent: 본문\r\n',
    );
    expect(withField(text, 'sent')).toBe(
      '---\r\nid: 1\r\nstatus: 완료\r\n---\r\n\r\nsent: 본문\r\n',
    );
    expect(withField('머리말 없음', 'sent', 'x')).toBe('머리말 없음');
  });
  it('처리 기록이 없으면 제목부터 만든다', () => {
    expect(appendResult('본문\n\n', '- 반려')).toBe(
      '본문\n\n## 처리 기록\n\n- 반려\n',
    );
    expect(appendResult('본문\n\n## 처리 기록\n- 가\n', '- 반려')).toBe(
      '본문\n\n## 처리 기록\n- 가\n\n- 반려\n',
    );
  });
});
