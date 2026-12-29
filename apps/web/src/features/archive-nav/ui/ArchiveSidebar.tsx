import {
  Button,
  SidebarNavigation,
  SidebarNavigationGroup,
  SidebarNavigationItem,
} from '@haekii-studio/ui-react';
import { ARCHIVE_NAME, BRAND, type ArchiveProject } from '@pinproof/shared';
import { Link } from '@tanstack/react-router';
import { ARCHIVE_VERSION } from '@/shared/config/version';
import { nextThemePref, themeLabel, type ThemePref } from '@/shared/lib/theme';
import {
  ArchiveIcon,
  ChartBarIcon,
  ExternalIcon,
  FolderIcon,
  FolderPlusIcon,
  LayersIcon,
  PinIcon,
  ServerIcon,
} from '@/shared/ui/kit/icon';
import { ThemeModeIcon } from '@/shared/ui/kit/theme-mode-icon';

export type ArchiveView = 'analytics' | 'explorer';

export interface ArchiveSidebarProps {
  view: ArchiveView;
  onSelectView: (view: ArchiveView) => void;
  projects: ArchiveProject[];
  /** null 이면 모든 프로젝트 */
  projectId: string | null;
  onSelectProject: (projectId: string | null) => void;
  /** 목록에 나올 항목 수 */
  itemCount: number;
  /** 모든 프로젝트의 항목 수(서버에만 있는 항목 포함) */
  totalCount: number;
  /** 프로젝트를 고르지 않은 항목이 있어 모두 보는 자리가 필요한지 */
  showAll: boolean;
  supportsFs: boolean;
  onConnectFolder: () => void;
  /** 연결한 서버 주소. 없으면 null */
  serverHost: string | null;
  /** DB 에 있는 항목 수. 읽지 못했으면 null */
  serverCount: number | null;
  onOpenServer: () => void;
  theme: ThemePref;
  onCycleTheme: () => void;
}

export function ArchiveBrand() {
  return (
    <span className='inline-flex items-center gap-2 text-sm font-extrabold tracking-tight'>
      <PinIcon size={22} />
      {ARCHIVE_NAME}
    </span>
  );
}

export function ArchiveSidebar({
  view,
  onSelectView,
  projects,
  projectId,
  onSelectProject,
  itemCount,
  totalCount,
  showAll,
  supportsFs,
  onConnectFolder,
  serverHost,
  serverCount,
  onOpenServer,
  theme,
  onCycleTheme,
}: ArchiveSidebarProps) {
  return (
    <SidebarNavigation
      label={`${ARCHIVE_NAME} 메뉴`}
      className='h-full'
      header={<ArchiveBrand />}
      footer={
        <>
          <div className='flex items-center gap-2'>
            <Link
              to='/'
              className='inline-flex h-7 items-center gap-1 rounded-[2px] border border-line px-2 text-[11px] text-ink-soft transition-colors hover:bg-wash hover:text-ink'
            >
              온보딩 페이지
              <ExternalIcon size={11} />
            </Link>
            <span className='font-mono text-[11px] text-ink-soft'>
              {ARCHIVE_VERSION}
            </span>
            <Button
              size='s'
              variant='plain'
              className='ml-auto'
              aria-label={`테마: ${themeLabel(theme)} · 누르면 ${themeLabel(nextThemePref(theme))}`}
              title={`테마: ${themeLabel(theme)}`}
              start={<ThemeModeIcon pref={theme} size={16} />}
              onClick={onCycleTheme}
            />
          </div>
        </>
      }
    >
      <SidebarNavigationGroup>
        <SidebarNavigationItem
          icon={<ChartBarIcon size={15} />}
          current={view === 'analytics'}
          onClick={() => onSelectView('analytics')}
        >
          대시보드
        </SidebarNavigationItem>
        <SidebarNavigationItem
          icon={<ArchiveIcon size={15} />}
          badge={itemCount}
          current={view === 'explorer'}
          onClick={() => onSelectView('explorer')}
        >
          목록
        </SidebarNavigationItem>
      </SidebarNavigationGroup>

      <SidebarNavigationGroup label='프로젝트'>
        {showAll && (
          <SidebarNavigationItem
            icon={<LayersIcon size={15} />}
            badge={totalCount}
            current={projectId === null}
            onClick={() => onSelectProject(null)}
          >
            모든 프로젝트
          </SidebarNavigationItem>
        )}
        {projects.map((project) => (
          <SidebarNavigationItem
            key={project.id}
            icon={<FolderIcon size={15} />}
            badge={project.items.length}
            current={projectId === project.id}
            onClick={() => onSelectProject(project.id)}
          >
            {project.name}
          </SidebarNavigationItem>
        ))}
        <SidebarNavigationItem
          icon={<FolderPlusIcon size={15} />}
          disabled={!supportsFs}
          onClick={onConnectFolder}
        >
          폴더 연결
        </SidebarNavigationItem>
      </SidebarNavigationGroup>

      <SidebarNavigationGroup label={`${BRAND} 서버`}>
        <SidebarNavigationItem
          icon={<ServerIcon size={15} />}
          badge={serverHost ? (serverCount ?? undefined) : undefined}
          onClick={onOpenServer}
        >
          {serverHost ? serverHost.replace(/^https?:\/\//, '') : '서버 연결'}
        </SidebarNavigationItem>
      </SidebarNavigationGroup>
    </SidebarNavigation>
  );
}
