import { type ReactNode } from 'react';
import { ArchiveDrawerProvider } from '@/app/layout/archive-drawer-context';

/** 소개 페이지와 PINProof Archive 는 각자 머리와 테마 버튼을 가지므로, 껍데기는 공유 상태만 두른다 */
export function AppShellLayout({ children }: { children: ReactNode }) {
  return <ArchiveDrawerProvider>{children}</ArchiveDrawerProvider>;
}
