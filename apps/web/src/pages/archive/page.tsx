import { Button, Callout, Drawer, EmptyState, Spinner, useToast } from '@haekii-studio/ui-react';
import { ARCHIVE_NAME } from '@pinproof/shared';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useArchiveDrawer } from '@/app/layout/archive-drawer-context';
import {
  useArchiveProjects,
  type ArchiveNotice,
} from '@/entities/pinproof-item/model/use-archive-store';
import { ArchiveAnalyticsPanel } from '@/features/archive-analytics/ui/ArchiveAnalyticsPanel';
import { EMPTY_FILTERS, type ItemFilters } from '@/features/archive-explorer/model/filter-items';
import { ArchiveExplorer } from '@/features/archive-explorer/ui/ArchiveExplorer';
import type { ItemAction } from '@/features/archive-explorer/ui/ItemActionDialog';
import {
  ArchiveBrand,
  ArchiveSidebar,
  type ArchiveView,
} from '@/features/archive-nav/ui/ArchiveSidebar';
import { cn } from '@/shared/lib/cn';
import { FolderPlusIcon, MenuIcon, RefreshIcon } from '@/shared/ui/kit/icon';
import { useModal } from '@/shared/ui/kit/use-modal';

export const Route = createFileRoute('/archive/')({
  component: ArchivePage,
});

function ArchivePage() {
  const toast = useToast();
  const notify = useCallback(
    ({ message, failed }: ArchiveNotice) =>
      toast.show({ title: message, color: failed ? 'danger' : 'neutral' }),
    [toast],
  );
  const archive = useArchiveProjects(notify);
  const { projects } = archive;
  const { theme, setTheme } = useArchiveDrawer();

  const [view, setView] = useState<ArchiveView>('analytics');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ItemFilters>(EMPTY_FILTERS);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useModal(menuOpen);

  // 고른 프로젝트의 연결이 끊기면 모든 프로젝트로 돌아간다
  const project =
    projects.find((p) => p.id === chosenId) ?? (projects.length === 1 ? projects[0] : null);
  const items = useMemo(
    () =>
      (project ? [project] : projects)
        .flatMap((p) => p.items)
        .sort((a, b) => (b.created || '').localeCompare(a.created || '') || b.id - a.id),
    [project, projects],
  );

  const openList = (next: ItemFilters, key: string | null = null) => {
    setFilters(next);
    setSelectedKey(key);
    setView('explorer');
  };

  const runAction = async (action: ItemAction) => {
    if (action.kind === 'delete') await archive.deleteItems(action.items);
    else await archive.setItemsArchived(action.items, action.kind === 'archive');
    setSelectedKey(null);
  };

  const sidebar = (
    <ArchiveSidebar
      view={view}
      onSelectView={(next) => {
        setView(next);
        setSelectedKey(null);
        setMenuOpen(false);
      }}
      projects={projects}
      projectId={project?.id ?? null}
      onSelectProject={(id) => {
        setChosenId(id);
        setFilters(EMPTY_FILTERS);
        setSelectedKey(null);
        setMenuOpen(false);
      }}
      itemCount={items.length}
      supportsFs={archive.supportsFs}
      onConnectFolder={() => {
        setMenuOpen(false);
        archive.connectFolder();
      }}
      theme={theme}
      onChangeTheme={setTheme}
    />
  );

  return (
    <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-surface p-3 lg:block">
        {sidebar}
      </aside>

      <div className="sticky top-0 z-20 flex h-13 items-center gap-1 border-b border-line bg-surface px-2 lg:hidden">
        <Button
          variant="plain"
          aria-label="메뉴 열기"
          start={<MenuIcon size={17} />}
          onClick={() => setMenuOpen(true)}
        />
        <ArchiveBrand />
      </div>
      <Drawer
        ref={menuRef}
        id="archive-menu"
        placement="start"
        label={ARCHIVE_NAME}
        onClose={() => setMenuOpen(false)}
      >
        {sidebar}
      </Drawer>

      <main
        className={cn(
          'flex min-w-0 flex-col gap-4 p-4 sm:p-6',
          // 목록은 화면 높이를 채우고 목록과 상세가 따로 스크롤한다
          view === 'explorer' && 'lg:h-dvh',
        )}
      >
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight">
            {project?.name ?? (projects.length > 0 ? '모든 프로젝트' : ARCHIVE_NAME)}
          </h1>
          <div className="flex gap-1.5">
            {project && (
              <Button
                size="s"
                variant="plain"
                onClick={() => archive.disconnectProject(project.id)}
              >
                연결 해제
              </Button>
            )}
            {projects.length > 0 && (
              <Button
                size="s"
                variant="outlined"
                start={<RefreshIcon size={13} />}
                onClick={archive.refresh}
              >
                새로 읽기
              </Button>
            )}
          </div>
        </header>

        {archive.permissionNeeded.map((entry) => (
          <Callout key={entry.id} color="neutral" size="s">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{entry.name}</strong> 폴더를 다시 열려면 권한이 필요합니다.
              </span>
              <span className="flex gap-1.5">
                <Button size="s" variant="plain" onClick={() => archive.disconnectProject(entry.id)}>
                  연결 해제
                </Button>
                <Button size="s" onClick={() => archive.grantStoredPermission(entry)}>
                  권한 허용
                </Button>
              </span>
            </div>
          </Callout>
        ))}

        {archive.isLoading ? (
          <div className="flex flex-1 items-center justify-center py-24">
            <Spinner label="불러오는 중" />
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            className="min-h-[60dvh]"
            title="연결된 프로젝트 폴더가 없습니다"
            description={
              archive.supportsFs
                ? '.pinproof/ 가 있는 프로젝트 폴더를 연결하면 기록이 열립니다.'
                : '폴더 연결은 Chrome 이나 Edge 에서 할 수 있습니다.'
            }
            actions={
              <Button
                start={<FolderPlusIcon size={15} />}
                disabled={!archive.supportsFs}
                onClick={archive.connectFolder}
              >
                폴더 연결
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState className="min-h-[60dvh]" title="아직 담은 항목이 없습니다" />
        ) : view === 'analytics' ? (
          <ArchiveAnalyticsPanel items={items} showProject={!project} onOpenList={openList} />
        ) : (
          <ArchiveExplorer
            items={items}
            showProject={!project}
            filters={filters}
            onChangeFilters={setFilters}
            selectedKey={selectedKey}
            onSelectKey={setSelectedKey}
            onAction={runAction}
          />
        )}
      </main>
    </div>
  );
}
