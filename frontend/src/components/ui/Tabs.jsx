import { useId, useRef } from 'react';
import { cn } from '@/lib/cn';

/**
 * Accessible tabs (WAI-ARIA, automatic activation, arrow-key navigation).
 * @param {{ tabs: Array<{ value: string, label: string, icon?: React.ComponentType }>, value: string,
 *   onValueChange: (v: string) => void, label: string, variant?: 'underline'|'pill' }} props
 */
export function Tabs({ tabs, value, onValueChange, label, variant = 'underline', className }) {
  const baseId = useId();
  const listRef = useRef(null);

  const onKeyDown = (e) => {
    const index = tabs.findIndex((t) => t.value === value);
    let next = null;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    onValueChange(tabs[next].value);
    listRef.current?.querySelectorAll('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'scrollbar-thin flex max-w-full overflow-x-auto',
        variant === 'underline' ? 'gap-1 border-b border-border' : 'inline-flex gap-1 rounded-lg bg-muted p-1',
        className,
      )}
    >
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            id={`${baseId}-tab-${tab.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${baseId}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(tab.value)}
            className={cn(
              'inline-flex shrink-0 items-center gap-2 text-sm font-medium whitespace-nowrap transition-colors',
              variant === 'underline'
                ? cn('-mb-px border-b-2 px-3 py-2.5', selected ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')
                : cn('h-8 rounded-md px-3', selected ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'),
            )}
          >
            {tab.icon && <tab.icon className="size-4" aria-hidden="true" />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** Panel paired with <Tabs>; pass the same label. */
export function TabPanel({ className, children, label }) {
  return (
    <div role="tabpanel" aria-label={label} tabIndex={0} className={cn('focus-visible:outline-none', className)}>
      {children}
    </div>
  );
}
