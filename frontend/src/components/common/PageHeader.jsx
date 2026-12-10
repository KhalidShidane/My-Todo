import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useUtils';
import { cn } from '@/lib/cn';

/**
 * Page title row with optional breadcrumbs, description and actions. Also sets document.title.
 * @param {{ title: string, description?: React.ReactNode, breadcrumbs?: Array<{ label: string, to?: string }>,
 *   actions?: React.ReactNode, documentTitle?: string }} props
 */
export function PageHeader({ title, description, breadcrumbs, actions, documentTitle, className }) {
  useDocumentTitle(documentTitle ?? title);
  return (
    <div className={cn('mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {breadcrumbs && (
          <nav aria-label="Breadcrumb" className="mb-2">
            <ol className="flex flex-wrap items-center gap-1 text-small text-muted-foreground">
              {breadcrumbs.map((b, i) => (
                <li key={b.label} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight className="size-3.5" aria-hidden="true" />}
                  {b.to ? (
                    <Link to={b.to} className="hover:text-foreground">
                      {b.label}
                    </Link>
                  ) : (
                    <span aria-current="page" className="text-foreground">
                      {b.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <h1 tabIndex={-1} className="text-page-title text-foreground outline-none" data-page-title>
          {title}
        </h1>
        {description && <p className="mt-1 text-body text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
