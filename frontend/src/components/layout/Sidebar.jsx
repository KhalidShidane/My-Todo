import { NavLink, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck } from 'lucide-react';
import { Avatar, Button, Tooltip } from '@/components/ui';
import { Logo, LogoMark } from '@/components/common/Logo';
import { selectIsAdmin, selectUser } from '@/features/auth/authSlice';
import { selectTaskStats } from '@/features/tasks/taskQueries';
import { sidebarToggled } from '@/state/uiSlice';
import { cn } from '@/lib/cn';
import { MAIN_NAV } from './navigation';

function NavItem({ to, label, icon: Icon, count, collapsed, onNavigate }) {
  const link = (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive ? 'bg-sidebar-accent text-foreground' : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/70 hover:text-foreground',
        )
      }
      aria-label={collapsed ? label : undefined}
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('size-[18px] shrink-0', isActive ? 'text-primary-text' : 'text-muted-foreground group-hover:text-foreground')} aria-hidden="true" />
          {!collapsed && <span className="flex-1 truncate">{label}</span>}
          {!collapsed && count > 0 && <span className="text-xs text-muted-foreground tabular">{count}</span>}
        </>
      )}
    </NavLink>
  );
  return collapsed ? (
    <Tooltip content={label} side="right" className="w-full">
      {link}
    </Tooltip>
  ) : (
    link
  );
}

/**
 * Workspace sidebar. `collapsed` renders an icon rail (tablet); `onNavigate` closes the mobile drawer.
 * @param {{ collapsed?: boolean, onNavigate?: () => void, showCollapseToggle?: boolean }} props
 */
export function Sidebar({ collapsed = false, onNavigate, showCollapseToggle = true }) {
  const dispatch = useDispatch();
  const user = useSelector(selectUser);
  const isAdmin = useSelector(selectIsAdmin);
  const stats = useSelector(selectTaskStats);

  const counts = { open: stats.open, today: stats.dueToday };
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className={cn('flex h-16 shrink-0 items-center gap-2 px-4 pt-2', collapsed && 'justify-center px-2')}>
        {collapsed ? <LogoMark /> : <Logo to="/dashboard" />}
        {showCollapseToggle && !collapsed && (
          <Button variant="subtle" size="icon-sm" className="ml-auto" onClick={() => dispatch(sidebarToggled())} aria-label="Collapse sidebar">
            <PanelLeftClose />
          </Button>
        )}
      </div>

      <nav aria-label="Main" className={cn('scrollbar-thin flex-1 overflow-y-auto px-3 pt-8 pb-2', collapsed && 'px-2 pt-2')}>
        <ul className="flex flex-col gap-1.5">
          {MAIN_NAV.map((item) => (
            <li key={item.to}>
              <NavItem {...item} count={item.count ? counts[item.count] : 0} collapsed={collapsed} onNavigate={onNavigate} />
            </li>
          ))}
          {isAdmin && (
            <li className="mt-1">
              <NavItem to="/admin" label="Admin" icon={ShieldCheck} collapsed={collapsed} onNavigate={onNavigate} />
            </li>
          )}
        </ul>
      </nav>

      <div className={cn('shrink-0 border-t border-sidebar-border p-3', collapsed && 'px-2')}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-1">
            <Tooltip content="Settings" side="right">
              <NavLink to="/settings" aria-label="Settings" className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
                <Settings className="size-[18px]" />
              </NavLink>
            </Tooltip>
            <Button variant="subtle" size="icon" onClick={() => dispatch(sidebarToggled())} aria-label="Expand sidebar">
              <PanelLeftOpen />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link to="/profile" onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 hover:bg-sidebar-accent">
              <Avatar name={user?.name ?? ''} src={user?.avatarUrl} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">{user?.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{user?.email}</span>
              </span>
            </Link>
            <NavLink
              to="/settings"
              onClick={onNavigate}
              aria-label="Settings"
              className={({ isActive }) =>
                cn('flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-sidebar-accent hover:text-foreground', isActive ? 'bg-sidebar-accent text-foreground' : 'text-muted-foreground')
              }
            >
              <Settings className="size-[18px]" />
            </NavLink>
          </div>
        )}
      </div>
    </div>
  );
}
