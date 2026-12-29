import {
  Button,
  Callout,
  Drawer,
  EmptyState,
  Spinner,
  useToast,
} from '@haekii-studio/ui-react';
import { ARCHIVE_NAME } from '@pinproof/shared';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useArchiveDrawer } from '@/app/layout/archive-drawer-context';
import {
  useArchiveProjects,
  type ArchiveNotice,
} from '@/entities/pinproof-item/model/use-archive-store';
import { mergeHandoffs } from '@/entities/handoff/model/archive-entry';
import { useServerHandoffs } from '@/entities/handoff/model/use-server-handoffs';
import { ArchiveAnalyticsPanel } from '@/features/archive-analytics/ui/ArchiveAnalyticsPanel';
import {
  EMPTY_FILTERS,
  type ItemFilters,
} from '@/features/archive-explorer/model/filter-items';
import { ArchiveExplorer } from '@/features/archive-explorer/ui/ArchiveExplorer';
import type { ItemAction } from '@/features/archive-explorer/ui/ItemActionDialog';
import {
  ArchiveBrand,
  ArchiveSidebar,
  type ArchiveView,
} from '@/features/archive-nav/ui/ArchiveSidebar';
import {
  ServerDialog,
  serverErrorText,
} from '@/features/server-connect/ui/ServerDialog';
import { SERVED_HOST } from '@/shared/config/served-host';
import { cn } from '@/shared/lib/cn';
import {
  FolderPlusIcon,
  MenuIcon,
  RefreshIcon,
  ServerIcon,
} from '@/shared/ui/kit/icon';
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
  const server = useServerHandoffs();
  const { theme, cycleTheme } = useArchiveDrawer();

  const [view, setView] = useState<ArchiveView>('analytics');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ItemFilters>(EMPTY_FILTERS);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const menuRef = useModal(menuOpen);

  const entries = useMemo(
    () =>
      mergeHandoffs(
        projects.flatMap((p) => p.items),
        server.handoffs,
      ),
    [projects, server.handoffs],
  );
  // 서버에만 있는 항목은 프로젝트를 모르므로 모든 프로젝트에서만 나온다
  const showAll = projects.length !== 1 || entries.some((e) => !e.local);
  // 고른 프로젝트의 연결이 끊기면 모든 프로젝트로 돌아간다
  const project =
    projects.find((p) => p.id === chosenId) ?? (showAll ? null : projects[0]);
  const items = useMemo(
    () =>
      project
        ? entries.filter((e) => e.local && e.projectId === project.id)
        : entries,
    [project, entries],
  );
  const connected = projects.length > 0 || server.host !== null;

  const openList = (next: ItemFilters, key: string | null = null) => {
    setFilters(next);
    setSelectedKey(key);
    setView('explorer');
  };

  const runAction = async (action: ItemAction) => {
    if (action.kind === 'delete') await archive.deleteItems(action.items);
    else
      await archive.setItemsArchived(action.items, action.kind === 'archive');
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
      totalCount={entries.length}
      showAll={showAll && connected}
      supportsFs={archive.supportsFs}
      onConnectFolder={() => {
        setMenuOpen(false);
        archive.connectFolder();
      }}
      serverHost={server.host}
      serverCount={
        server.isRead
          ? entries.filter((e) => e.handoffs.length > 0).length
          : null
      }
      onOpenServer={() => {
        setMenuOpen(false);
        setServerOpen(true);
      }}
      theme={theme}
      onCycleTheme={cycleTheme}
    />
  );

  const connectFolderButton = (
    <Button
      start={<FolderPlusIcon size={15} />}
      disabled={!archive.supportsFs}
      onClick={archive.connectFolder}
    >
      폴더 연결
    </Button>
  );
  const connectServerButton = (
    <Button
      variant={SERVED_HOST ? undefined : 'outlined'}
      start={<ServerIcon size={15} />}
      onClick={() => setServerOpen(true)}
    >
      서버 연결
    </Button>
  );

  return (
    <div className='lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]'>
      <aside className='sticky top-0 hidden h-dvh border-r border-line bg-surface p-3 lg:block'>
        {sidebar}
      </aside>

      <div className='sticky top-0 z-20 flex h-13 items-center gap-1 border-b border-line bg-surface px-2 lg:hidden'>
        <Button
          variant='plain'
          aria-label='메뉴 열기'
          start={<MenuIcon size={17} />}
          onClick={() => setMenuOpen(true)}
        />
        <ArchiveBrand />
      </div>
      <Drawer
        ref={menuRef}
        id='archive-menu'
        placement='start'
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
        <header className='flex flex-wrap items-center justify-between gap-2'>
          <h1 className='text-xl font-bold tracking-tight'>
            {project?.name ?? (connected ? '모든 프로젝트' : ARCHIVE_NAME)}
          </h1>
          <div className='flex gap-1.5'>
            {project && (
              <Button
                size='s'
                variant='plain'
                onClick={() => archive.disconnectProject(project.id)}
              >
                연결 해제
              </Button>
            )}
            {connected && (
              <Button
                size='s'
                variant='outlined'
                start={<RefreshIcon size={13} />}
                onClick={() =>
                  Promise.all([server.refresh(), archive.refresh()])
                }
              >
                새로 읽기
              </Button>
            )}
          </div>
        </header>

        {archive.permissionNeeded.map((entry) => (
          <Callout key={entry.id} color='neutral' size='s'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span>
                <strong>{entry.name}</strong> 폴더를 다시 열려면 권한이
                필요합니다.
              </span>
              <span className='flex gap-1.5'>
                <Button
                  size='s'
                  variant='plain'
                  onClick={() => archive.disconnectProject(entry.id)}
                >
                  연결 해제
                </Button>
                <Button
                  size='s'
                  onClick={() => archive.grantStoredPermission(entry)}
                >
                  권한 허용
                </Button>
              </span>
            </div>
          </Callout>
        ))}

        {server.error && (
          <Callout color='danger' size='s' role='alert'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span>{serverErrorText(server.error)}</span>
              <Button
                size='s'
                variant='plain'
                onClick={() => setServerOpen(true)}
              >
                연결 바꾸기
              </Button>
            </div>
          </Callout>
        )}

        {archive.isLoading || (server.isLoading && projects.length === 0) ? (
          <div className='flex flex-1 items-center justify-center py-24'>
            <Spinner label='불러오는 중' />
          </div>
        ) : !connected ? (
          <EmptyState
            className='min-h-[60dvh]'
            title='연결된 폴더나 서버가 없습니다'
            description={
              SERVED_HOST
                ? '서버를 연결하면 쌓인 항목이 열립니다.'
                : archive.supportsFs
                  ? '.pinproof/ 가 있는 프로젝트 폴더를 연결하면 기록이 열립니다.'
                  : '폴더 연결은 Chrome 이나 Edge 에서 할 수 있습니다.'
            }
            actions={
              <>
                {!SERVED_HOST && connectFolderButton}
                {connectServerButton}
              </>
            }
          />
        ) : items.length === 0 ? (
          // 서버를 못 읽었으면 항목이 없는지 알 수 없다
          !server.error && (
            <EmptyState
              className='min-h-[60dvh]'
              title='아직 담은 항목이 없습니다'
            />
          )
        ) : view === 'analytics' ? (
          <ArchiveAnalyticsPanel
            key={project?.id ?? 'all'}
            items={items}
            showProject={!project}
            showDb={server.host !== null}
            onOpenList={openList}
          />
        ) : (
          <ArchiveExplorer
            items={items}
            showProject={!project}
            notConnected={{
              local: projects.length === 0 && (
                <EmptyState
                  className='flex-1'
                  title='연결된 폴더가 없습니다'
                  actions={connectFolderButton}
                />
              ),
              db: server.host === null && (
                <EmptyState
                  className='flex-1'
                  title='연결된 서버가 없습니다'
                  actions={connectServerButton}
                />
              ),
            }}
            filters={filters}
            onChangeFilters={setFilters}
            selectedKey={selectedKey}
            onSelectKey={setSelectedKey}
            onAction={runAction}
          />
        )}
      </main>

      <ServerDialog
        open={serverOpen}
        host={server.host}
        onConnect={server.connect}
        onDisconnect={server.disconnect}
        onClose={() => setServerOpen(false)}
      />
    </div>
  );
}
