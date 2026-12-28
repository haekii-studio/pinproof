import { BRAND } from '@pinproof/shared';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useArchiveDrawer } from '@/app/layout/archive-drawer-context';
import { LINKS } from '@/features/onboarding/model/links';
import { ArchiveWall } from '@/features/onboarding/ui/ArchiveWall';
import { InstallSection } from '@/features/onboarding/ui/InstallSection';
import { LocalFlow } from '@/features/onboarding/ui/LocalFlow';
import { WorkflowFilm } from '@/features/onboarding/ui/WorkflowFilm';
import '@/features/onboarding/ui/onboarding.css';
import { ONBOARDING_VERSION } from '@/shared/config/version';
import { themeLabel } from '@/shared/lib/theme';
import { PinIcon } from '@/shared/ui/kit/icon';
import { ThemeModeIcon } from '@/shared/ui/kit/theme-mode-icon';

export const Route = createFileRoute('/')({
  component: OnboardingPage,
});

function OnboardingHeader() {
  const { theme, cycleTheme } = useArchiveDrawer();
  return (
    <header>
      <Link className="logo" to="/">
        <PinIcon size={21} />
        {BRAND}
      </Link>
      <nav aria-label="주요 메뉴">
        <Link to="/archive">Archive</Link>
        <a href="#start">설치</a>
        <button
          type="button"
          onClick={cycleTheme}
          aria-label={`테마 변경 (현재: ${themeLabel(theme)})`}
        >
          <ThemeModeIcon pref={theme} size={18} />
        </button>
      </nav>
    </header>
  );
}

function OnboardingPage() {
  return (
    <div className="onb">
      <main>
        <WorkflowFilm header={<OnboardingHeader />} />
        <ArchiveWall />
        <LocalFlow />
        <InstallSection />
      </main>
      <footer>
        <div className="wrap">
          <span>
            <b>{BRAND}</b> 버전 {ONBOARDING_VERSION}
          </span>
          <a href={LINKS.repo}>GitHub</a>
        </div>
      </footer>
    </div>
  );
}
