import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Compass, RotateCcw, ShieldAlert, TriangleAlert } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui';
import { Logo } from '@/components/common/Logo';
import { useDocumentTitle } from '@/hooks/useUtils';

function ErrorShell({ icon: Icon, code, title, description, actions, standalone }) {
  const body = (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      {code && <p className="mt-6 text-overline text-primary-text">{code}</p>}
      <h1 className="mt-2 text-page-title text-foreground">{title}</h1>
      <p className="mt-2 text-body text-muted-foreground">{description}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-2">{actions}</div>
    </div>
  );
  if (!standalone) return body;
  return (
    <div className="min-h-dvh px-4 py-6 sm:px-6">
      <Logo />
      {body}
    </div>
  );
}

export function NotFoundPage({ standalone = false, title = 'Page not found', description = "The page you're looking for doesn't exist or has moved." }) {
  useDocumentTitle('Not found');
  return (
    <ErrorShell
      standalone={standalone}
      icon={Compass}
      code="404"
      title={title}
      description={description}
      actions={
        <>
          <ButtonLink to="/dashboard">Go to dashboard</ButtonLink>
          <ButtonLink to="/" variant="outline">
            Home
          </ButtonLink>
        </>
      }
    />
  );
}

export function ForbiddenPage() {
  useDocumentTitle('Access denied');
  return (
    <ErrorShell
      icon={ShieldAlert}
      code="403"
      title="You don't have access to this page"
      description="This area is only available to administrators. If you think this is a mistake, contact your workspace admin."
      actions={<ButtonLink to="/dashboard">Back to dashboard</ButtonLink>}
    />
  );
}

/** Route-level error boundary (errorElement). Keeps a recovery path instead of a blank screen. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage standalone />;
  console.error(error);
  return (
    <ErrorShell
      standalone
      icon={TriangleAlert}
      title="Something went wrong"
      description="An unexpected error occurred while showing this page. Try again, or go back to your dashboard."
      actions={
        <>
          <Button onClick={() => window.location.reload()}>
            <RotateCcw /> Try again
          </Button>
          <ButtonLink to="/dashboard" variant="outline">
            Go to dashboard
          </ButtonLink>
        </>
      }
    />
  );
}
