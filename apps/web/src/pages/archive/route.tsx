import { ToastProvider } from '@haekii-studio/ui-react';
import { Outlet, createFileRoute } from '@tanstack/react-router';
import '@/app/theme/archive.css';

export const Route = createFileRoute('/archive')({
  component: ArchiveLayout,
});

function ArchiveLayout() {
  return (
    <div data-hkui-theme="pinproof" className="min-h-dvh bg-bg text-ink">
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    </div>
  );
}
