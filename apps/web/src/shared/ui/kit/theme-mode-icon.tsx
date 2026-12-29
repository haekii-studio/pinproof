import type { ThemePref } from '@/shared/lib/theme';
import { MonitorIcon, MoonIcon, SunIcon } from './icon';

/** 지금 고른 테마를 나타내는 아이콘 */
export function ThemeModeIcon({
  pref,
  size = 14,
}: {
  pref: ThemePref;
  size?: number;
}) {
  if (pref === 'light') return <SunIcon size={size} />;
  if (pref === 'dark') return <MoonIcon size={size} />;
  return <MonitorIcon size={size} />;
}
