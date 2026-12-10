import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { X } from 'lucide-react';
import { mobileNavSet } from '@/state/uiSlice';
import { cn } from '@/lib/cn';
import { Sidebar } from './Sidebar';
import { MOBILE_TABS } from './navigation';

/** Off-canvas drawer holding the full sidebar on screens < md (uses a modal <dialog>). */
export function MobileDrawer() {
  const dispatch = useDispatch();
  const open = useSelector((s) => s.ui.mobileNavOpen);
  const ref = useRef(null);
  const location = useLocation();
  const close = () => dispatch(mobileNavSet(false));

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    dispatch(mobileNavSet(false));
  }, [location.pathname, dispatch]);

  return (
    <dialog
      ref={ref}
      aria-label="Navigation"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) close();
      }}
      className="m-0 h-dvh max-h-none w-[min(20rem,86vw)] max-w-none border-r border-sidebar-border bg-sidebar p-0 open:animate-slide-in-left"
    >
      {open && (
        <div className="relative h-full">
          <button
            type="button"
            onClick={close}
            className="absolute top-3.5 right-3 z-10 inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent"
            aria-label="Close navigation"
          >
            <X className="size-5" />
          </button>
          <Sidebar onNavigate={close} showCollapseToggle={false} />
        </div>
      )}
    </dialog>
  );
}

/** Bottom tab bar for phones: thumb-reachable primary destinations. */
export function MobileTabBar() {
  const tab = (item) => (
    <NavLink
      key={item.to}
      to={item.to}
      className={({ isActive }) =>
        cn('flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-primary-text' : 'text-muted-foreground')
      }
    >
      <item.icon className="size-5" aria-hidden="true" />
      {item.label}
    </NavLink>
  );
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
      <div className="flex h-16 items-stretch">
        {MOBILE_TABS.map(tab)}
      </div>
    </nav>
  );
}
