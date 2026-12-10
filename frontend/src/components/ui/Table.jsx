import { cn } from '@/lib/cn';

export function Table({ className, caption, children }) {
  return (
    <div className="scrollbar-thin w-full overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export const THead = ({ className, ...props }) => (
  <thead className={cn('border-b border-border bg-muted/60 text-left', className)} {...props} />
);
export const TBody = ({ className, ...props }) => <tbody className={cn('divide-y divide-border', className)} {...props} />;
export const TR = ({ className, ...props }) => <tr className={cn('transition-colors hover:bg-muted/50', className)} {...props} />;
export const TH = ({ className, ...props }) => (
  <th scope="col" className={cn('h-10 px-4 text-xs font-medium whitespace-nowrap text-muted-foreground', className)} {...props} />
);
export const TD = ({ className, ...props }) => <td className={cn('px-4 py-3 align-middle', className)} {...props} />;
