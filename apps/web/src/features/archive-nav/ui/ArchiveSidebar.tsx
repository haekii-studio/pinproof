import {
  SegmentedControl,
  SidebarNavigation,
  SidebarNavigationGroup,
  SidebarNavigationItem,
} from '@haekii-studio/ui-react';
import { ARCHIVE_NAME, BRAND, type ArchiveProject } from '@pinproof/shared';
import { Link } from '@tanstack/react-router';
import { SERVED_HOST } from '@/shared/config/served-host';
import { ARCHIVE_VERSION } from '@/shared/config/version';
import { themeLabel, type ThemePref } from '@/shared/lib/theme';
import {
  ArchiveIcon,
  ArrowRightIcon,
  ChartBarIcon,
  FolderIcon,
  FolderPlusIcon,
  LayersIcon,
  PinIcon,
  ServerIcon,
} from '@/shared/ui/kit/icon';

export type ArchiveView = 'analytics' | 'explorer';

const THEMES: ThemePref[] = ['system', 'light', 'dark'];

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
  onChangeTheme: (theme: ThemePref) => void;
}

export function ArchiveBrand() {
  return (
    <span className="inline-flex items-center gap-2 text-sm font-extrabold tracking-tight">
      <span className="inline-flex size-6 items-center justify-center rounded-[2px] bg-ink text-inverse">
        <PinIcon size={18} />
      </span>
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
  onChangeTheme,
}: ArchiveSidebarProps) {
  return (
    <SidebarNavigation
      label={`${ARCHIVE_NAME} 메뉴`}
      className="h-full"
      header={<ArchiveBrand />}
      footer={
        <>
          {/* PINProof 서버가 준 화면은 Archive 만 보여 준다 */}
          {!SERVED_HOST && (
            <SidebarNavigationGroup>
              <SidebarNavigationItem icon={<ArrowRightIcon size={15} />} render={<Link to="/" />}>
                소개
              </SidebarNavigationItem>
            </SidebarNavigationGroup>
          )}
          <SegmentedControl
            label="테마"
            size="s"
            className="mt-2"
            style={{ width: '100%' }}
            value={theme}
            onValueChange={(value) => onChangeTheme(value as ThemePref)}
            options={THEMES.map((value) => ({ value, label: themeLabel(value) }))}
          />
          <span className="mt-2 px-2 font-mono text-[11px] text-ink-soft">{ARCHIVE_VERSION}</span>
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

      <SidebarNavigationGroup label="프로젝트">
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
