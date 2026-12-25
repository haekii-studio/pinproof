import { type ReactNode } from 'react';
import { ArchiveDrawerProvider } from '@/app/layout/archive-drawer-context';
import type { ThemePref } from '@/shared/lib/theme';
import { MonitorIcon, MoonIcon, SunIcon } from '@/shared/ui/kit/icon';

export function ThemeModeIcon({ pref, size = 14 }: { pref: ThemePref; size?: number }) {
  if (pref === 'light') return <SunIcon size={size} />;
  if (pref === 'dark') return <MoonIcon size={size} />;
  return <MonitorIcon size={size} />;
}

/** 소개 페이지와 PINProof Archive 는 각자 머리와 테마 버튼을 가지므로, 껍데기는 공유 상태만 두른다 */
export function AppShellLayout({ children }: { children: ReactNode }) {
  return <ArchiveDrawerProvider>{children}</ArchiveDrawerProvider>;
}
