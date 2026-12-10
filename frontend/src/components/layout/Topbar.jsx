import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Menu, Search } from 'lucide-react';
import { Button } from '@/components/ui';
import { LogoMark } from '@/components/common/Logo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { mobileNavSet } from '@/state/uiSlice';
import { useHotkeys } from '@/hooks/useUtils';
import { NotificationMenu } from './NotificationMenu';
import { UserMenu } from './UserMenu';

/** Sticky top bar: search, notifications, theme, account. */
export function Topbar() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);

  const hotkeys = useMemo(() => ({ '/': () => searchRef.current?.focus() }), []);
  useHotkeys(hotkeys);

  const submitSearch = (e) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/tasks?q=${encodeURIComponent(q)}` : '/tasks');
    searchRef.current?.blur();
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur-md sm:gap-3 sm:px-6">
      <Button variant="subtle" size="icon" className="md:hidden" onClick={() => dispatch(mobileNavSet(true))} aria-label="Open navigation">
        <Menu />
      </Button>
      <LogoMark className="size-7 md:hidden" />

      <form role="search" onSubmit={submitSearch} className="relative hidden max-w-md flex-1 sm:block">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <label htmlFor="global-search" className="sr-only">
          Search tasks
        </label>
        <input
          ref={searchRef}
          id="global-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tasks…"
          maxLength={100}
          className="h-9 w-full rounded-lg border border-border bg-muted/60 pr-10 pl-9 text-sm text-foreground outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground focus:border-ring focus:bg-card focus:ring-3 focus:ring-ring/20"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-border px-1.5 text-[11px] text-muted-foreground">/</kbd>
      </form>

      <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
        <Button variant="subtle" size="icon" className="sm:hidden" onClick={() => navigate('/tasks')} aria-label="Search tasks">
          <Search />
        </Button>
        <NotificationMenu />
        <ThemeToggle />
        <div className="ml-1">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
