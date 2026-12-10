import { useId } from 'react';
import { cn } from '@/lib/cn';

/**
 * CSS-driven tooltip shown on hover and keyboard focus. The child must be focusable;
 * it receives aria-describedby via a wrapper.
 * @param {{ content: string, side?: 'top'|'right'|'bottom' }} props
 */
export function Tooltip({ content, side = 'top', children, className }) {
  const id = useId();
  const position = {
    top: 'bottom-full left-1/2 mb-2 -translate-x-1/2',
    bottom: 'top-full left-1/2 mt-2 -translate-x-1/2',
    right: 'left-full top-1/2 ml-2 -translate-y-1/2',
  }[side];
  return (
    <span className={cn('group/tooltip relative inline-flex', className)} aria-describedby={id}>
      {children}
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background shadow-md',
          'opacity-0 transition-opacity duration-150 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100',
          position,
        )}
      >
        {content}
      </span>
    </span>
  );
}
