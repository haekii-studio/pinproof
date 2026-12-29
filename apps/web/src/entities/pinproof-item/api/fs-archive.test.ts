import { describe, expect, it } from 'vitest';
import type { ArchiveItemDetail } from '@pinproof/shared';
import { deleteItemInFs, moveItemArchiveStateInFs } from './fs-archive';

class MemoryFile {
  kind = 'file';
  constructor(public data = new Blob([])) {}
  async getFile() {
    return this.data;
  }
  async createWritable() {
    const parts: BlobPart[] = [];
    return {
      write: async (part: BlobPart) => void parts.push(part),
      close: async () => void (this.data = new Blob(parts)),
    };
  }
}

class MemoryDir {
  kind = 'directory';
  entriesByName = new Map<string, MemoryDir | MemoryFile>();
  constructor(public name: string) {}
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    if (!this.entriesByName.has(name) && options?.create) {
      this.entriesByName.set(name, new MemoryDir(name));
    }
    const entry = this.entriesByName.get(name);
    if (!(entry instanceof MemoryDir))
      throw new DOMException('없음', 'NotFoundError');
    return entry;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.entriesByName.has(name) && options?.create) {
      this.entriesByName.set(name, new MemoryFile());
    }
    const entry = this.entriesByName.get(name);
    if (!(entry instanceof MemoryFile))
      throw new DOMException('없음', 'NotFoundError');
    return entry;
  }
  async removeEntry(name: string) {
    if (!this.entriesByName.delete(name))
      throw new DOMException('없음', 'NotFoundError');
  }
}

const MD =
  '---\nid: 7\ncategory: "버그"\nstatus: 완료\nreviewed: 2026-12-14T10:00\n---\n\n본문\n';

async function archivedItem() {
  const root = new MemoryDir('.pinproof');
  const items = await root.getDirectoryHandle('items', { create: true });
  const archive = await items.getDirectoryHandle('archive', { create: true });
  const assets = await archive.getDirectoryHandle('assets', { create: true });
  archive.entriesByName.set('007.md', new MemoryFile(new Blob([MD])));
  assets.entriesByName.set('007.png', new MemoryFile(new Blob(['before'])));
  assets.entriesByName.set(
    '007-after.png',
    new MemoryFile(new Blob(['after'])),
  );
  const item = (archived: boolean) =>
    ({ id: 7, fileName: '007.md', archived }) as ArchiveItemDetail;
  return {
    root: root as unknown as FileSystemDirectoryHandle,
    items,
    assets,
    item,
  };
}

describe('moving and deleting an item in the project folder', () => {
  it('moves both screenshots and clears the approval time when restored', async () => {
    const { root, items, assets, item } = await archivedItem();
    await moveItemArchiveStateInFs(root, item(true), false);

    const restored = await (
      await (await items.getFileHandle('007.md')).getFile()
    ).text();
    expect(restored).toContain('status: 대기');
    expect(restored).not.toContain('reviewed:');
    expect(assets.entriesByName.size).toBe(0);
    const pictures = await items.getDirectoryHandle('assets');
    expect([...pictures.entriesByName.keys()]).toEqual([
      '007.png',
      '007-after.png',
    ]);

    await moveItemArchiveStateInFs(root, item(false), true);
    expect([...assets.entriesByName.keys()]).toEqual([
      '007.png',
      '007-after.png',
    ]);
    expect(pictures.entriesByName.size).toBe(0);
  });

  it('deletes both screenshots', async () => {
    const { root, assets, item } = await archivedItem();
    await deleteItemInFs(root, item(true));
    expect(assets.entriesByName.size).toBe(0);
  });
});
