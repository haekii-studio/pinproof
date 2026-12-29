import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ArchiveItemDetail, ArchiveProject } from '@pinproof/shared';
import {
  deleteItemInFs,
  loadProjectFromHandle,
  moveItemArchiveStateInFs,
} from '@/entities/pinproof-item/api/fs-archive';
import {
  ensureReadWritePermission,
  findStoredProject,
  listStoredProjects,
  removeStoredProject,
  saveStoredProject,
  supportsDirectoryPicker,
  type StoredProjectHandle,
} from '@/entities/pinproof-item/model/fs-store';

const QUERY_KEY = ['pinproof-archive-projects'] as const;
/** 읽기 전에도 같은 배열을 돌려줘 화면이 다시 계산하지 않게 한다 */
const NO_PROJECTS: ArchiveProject[] = [];

export interface ArchiveNotice {
  message: string;
  failed?: boolean;
}

export function useArchiveProjects(notify: (notice: ArchiveNotice) => void) {
  const queryClient = useQueryClient();
  const [permissionNeeded, setPermissionNeeded] = useState<
    StoredProjectHandle[]
  >([]);
  const handleMapRef = useRef<Map<string, FileSystemDirectoryHandle>>(
    new Map(),
  );

  const fsQuery = useQuery({
    queryKey: QUERY_KEY,
    staleTime: 30_000,
    queryFn: async (): Promise<ArchiveProject[]> => {
      const stored = await listStoredProjects();
      const loaded: ArchiveProject[] = [];
      const needPerm: StoredProjectHandle[] = [];
      const nextHandles = new Map<string, FileSystemDirectoryHandle>();

      for (const entry of stored) {
        nextHandles.set(entry.id, entry.handle);
        const granted = await ensureReadWritePermission(entry.handle, false);
        if (!granted) {
          needPerm.push(entry);
          continue;
        }
        try {
          const project = await loadProjectFromHandle(
            entry.id,
            entry.name,
            entry.handle,
          );
          loaded.push(project);
        } catch {
          needPerm.push(entry);
        }
      }
      handleMapRef.current = nextHandles;
      setPermissionNeeded(needPerm);
      return loaded;
    },
  });

  const projects = fsQuery.data ?? NO_PROJECTS;

  const connectFolder = useCallback(async () => {
    if (!supportsDirectoryPicker()) {
      notify({
        message: '폴더 연결은 Chrome 이나 Edge 에서 할 수 있습니다.',
        failed: true,
      });
      return;
    }
    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker: (opts?: {
            mode?: 'read' | 'readwrite';
          }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      const handle = await picker({ mode: 'readwrite' });
      const known = await findStoredProject(handle);
      const id = known?.id ?? `fs-${handle.name}-${Date.now().toString(36)}`;
      // 다시 고른 폴더는 방금 받은 권한으로 바꿔 두고 새 프로젝트를 만들지 않는다
      await saveStoredProject({
        id,
        name: handle.name,
        handle,
        addedAt: known?.addedAt ?? Date.now(),
      });
      handleMapRef.current.set(id, handle);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      notify({
        message: known
          ? `"${handle.name}" 폴더는 이미 연결되어 있습니다.`
          : `"${handle.name}" 폴더를 연결했습니다.`,
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      notify({
        message: '폴더를 열지 못했습니다. 읽기/쓰기 권한을 확인해 주세요.',
        failed: true,
      });
    }
  }, [queryClient, notify]);

  const grantStoredPermission = useCallback(
    async (entry: StoredProjectHandle) => {
      const ok = await ensureReadWritePermission(entry.handle, true);
      if (ok) {
        await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        notify({ message: `"${entry.name}" 폴더 권한을 복원했습니다.` });
      }
    },
    [queryClient, notify],
  );

  const disconnectProject = useCallback(
    async (projectId: string) => {
      await removeStoredProject(projectId);
      handleMapRef.current.delete(projectId);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      notify({ message: '프로젝트 폴더 연결을 해제했습니다.' });
    },
    [queryClient, notify],
  );

  /** 연결한 폴더의 항목을 하나씩 고친다. 중간에 실패해도 실제 파일 상태를 다시 읽고, 모두 됐는지 돌려준다 */
  const changeItems = useCallback(
    async (
      items: ArchiveItemDetail[],
      change: (
        handle: FileSystemDirectoryHandle,
        item: ArchiveItemDetail,
      ) => Promise<void>,
    ): Promise<boolean> => {
      try {
        for (const item of items) {
          const handle = handleMapRef.current.get(item.projectId);
          if (handle) await change(handle, item);
        }
        return true;
      } catch {
        notify({
          message: '파일을 고치지 못했습니다. 폴더 권한을 확인해 주세요.',
          failed: true,
        });
        return false;
      } finally {
        await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      }
    },
    [queryClient, notify],
  );

  const setItemsArchived = useCallback(
    async (items: ArchiveItemDetail[], toArchived: boolean) => {
      const saved = await changeItems(items, (handle, item) =>
        moveItemArchiveStateInFs(handle, item, toArchived),
      );
      if (!saved) return;
      notify({
        message: toArchived
          ? `${items.length}개 항목을 보관함으로 옮겼습니다.`
          : `${items.length}개 항목을 대기로 되돌렸습니다.`,
      });
    },
    [changeItems, notify],
  );

  const deleteItems = useCallback(
    async (items: ArchiveItemDetail[]) => {
      const saved = await changeItems(items, deleteItemInFs);
      if (!saved) return;
      notify({ message: `${items.length}개 항목을 삭제했습니다.` });
    },
    [changeItems, notify],
  );

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    notify({ message: '프로젝트 기록을 새로 읽었습니다.' });
  }, [queryClient, notify]);

  return {
    projects,
    isLoading: fsQuery.isLoading,
    permissionNeeded,
    supportsFs: supportsDirectoryPicker(),
    connectFolder,
    grantStoredPermission,
    disconnectProject,
    setItemsArchived,
    deleteItems,
    refresh,
  };
}
