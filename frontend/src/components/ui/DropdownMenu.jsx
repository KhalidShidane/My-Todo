import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Accessible menu button. Arrow keys move between items, Esc closes and returns focus.
 * @param {{ trigger: (props: object) => React.ReactNode, items: Array<{ label?: string, icon?: React.ComponentType,
 *   onSelect?: () => void, destructive?: boolean, separator?: boolean, disabled?: boolean, description?: string }>,
 *   align?: 'start'|'end', header?: React.ReactNode, widthClass?: string }} props
 */
export function DropdownMenu({ trigger, items, align = 'end', header, widthClass = 'w-56', className }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!rootRef.current?.contains(e.target)) close(false);
    };
    document.addEventListener('mousedown', onPointer);
    const first = rootRef.current?.querySelector('[role="menuitem"]:not([disabled])');
    first?.focus();
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open, close]);

  const onMenuKeyDown = (e) => {
    const nodes = [...rootRef.current.querySelectorAll('[role="menuitem"]:not([disabled])')];
    const index = nodes.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      nodes[(index + 1) % nodes.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nodes[(index - 1 + nodes.length) % nodes.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      nodes[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      nodes[nodes.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div ref={rootRef} className={cn('relative inline-flex', className)}>
      {trigger({
        ref: triggerRef,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? menuId : undefined,
        onClick: () => setOpen((v) => !v),
        onKeyDown: (e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        },
      })}
      {open && (
        <div
          id={menuId}
          role="menu"
          onKeyDown={onMenuKeyDown}
          className={cn(
            'absolute top-full z-50 mt-2 animate-scale-in overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-lg',
            align === 'end' ? 'right-0' : 'left-0',
            widthClass,
          )}
        >
          {header}
          {items.map((item, i) =>
            item.separator ? (
              <div key={`sep-${i}`} role="separator" className="my-1 h-px bg-border" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect?.();
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none',
                  'hover:bg-accent focus-visible:bg-accent disabled:opacity-50',
                  item.destructive ? 'text-destructive-text' : 'text-foreground',
                )}
              >
                {item.icon && <item.icon className="size-4 shrink-0 opacity-80" aria-hidden="true" />}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{item.label}</span>
                  {item.description && <span className="truncate text-xs text-muted-foreground">{item.description}</span>}
                </span>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
