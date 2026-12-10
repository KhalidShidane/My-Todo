import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Info, Megaphone, TriangleAlert } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { MobileDrawer, MobileTabBar } from '@/components/layout/MobileNav';
import { TaskFormDialog } from '@/features/tasks/components/TaskFormDialog';
import { loadWorkspace } from '@/state/workspaceSlice';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/cn';
import { PageFallback } from '@/routes/PageFallback';
import { Button } from '@/components/ui';
import { apiClient } from '@/services/apiClient';
import { announcementLoaded } from '@/features/admin/adminSlice';
import { notificationsLoaded } from '@/features/notifications/notificationsSlice';
import { fetchNotifications } from '@/services/workspaceApi';

function AnnouncementBanner() {
  const { announcement } = useSelector((s) => s.admin.platformSettings);
  if (!announcement.enabled || !announcement.message) return null;
  const style = {
    info: { icon: Info, className: 'bg-primary-soft text-primary-text' },
    warning: { icon: TriangleAlert, className: 'bg-warning-soft text-warning-text' },
    success: { icon: Megaphone, className: 'bg-success-soft text-success-text' },
  }[announcement.variant];
  return (
    <div role="status" className={cn('flex items-center gap-2 px-4 py-2 text-sm sm:px-6', style.className)}>
      <style.icon className="size-4 shrink-0" aria-hidden="true" />
      <span>{announcement.message}</span>
    </div>
  );
}

/** Authenticated shell: sidebar (persistent ≥ lg, icon rail on md, drawer below md), top bar, content. */
export function AppLayout() {
  const dispatch = useDispatch();
  const location = useLocation();
  const collapsedPref = useSelector((s) => s.ui.sidebarCollapsed);
  const workspaceError = useSelector((s) => s.workspace.error);
  const isTablet = useMediaQuery('(min-width: 768px) and (max-width: 1023.98px)');
  const collapsed = isTablet ? !collapsedPref : collapsedPref; // tablet defaults to the icon rail

  useEffect(() => {
    dispatch(loadWorkspace());
    apiClient.get('/system/announcement').then(({ data }) => dispatch(announcementLoaded(data.data))).catch(() => {});
    let active = true;
    const refreshNotifications = async () => { try { const items = await fetchNotifications(); if (active) dispatch(notificationsLoaded(items)); } catch { /* the existing notification list remains usable during a short outage */ } };
    const timer = window.setInterval(refreshNotifications, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [dispatch]);

  // Move focus to the page heading after navigation so screen readers announce the change.
  useEffect(() => {
    const h1 = document.querySelector('[data-page-title]');
    if (h1 && document.activeElement === document.body) h1.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-[70] rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 border-r border-sidebar-border transition-[width] duration-200 md:block',
          collapsed ? 'w-[68px]' : 'w-64',
        )}
      >
        <Sidebar collapsed={collapsed} />
      </aside>
      <MobileDrawer />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <AnnouncementBanner />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-10 lg:px-8 lg:pt-8">
          {workspaceError && (
            <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive-text">
              <span>Could not load workspace data: {workspaceError}</span>
              <Button size="sm" variant="outline" onClick={() => { dispatch({ type: 'workspace/workspaceReset' }); dispatch(loadWorkspace()); }}>Try again</Button>
            </div>
          )}
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <MobileTabBar />
      <TaskFormDialog />
    </div>
  );
}
