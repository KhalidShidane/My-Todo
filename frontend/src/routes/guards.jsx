import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectAuth } from '@/features/auth/authSlice';
import { ForbiddenPage } from '@/features/errors/ErrorPages';
import { PageFallback } from './PageFallback';

// Route guards wait for the backend cookie check before deciding whether to redirect.

export function RequireAuth() {
  const { status, signedOutByUser } = useSelector(selectAuth);
  const location = useLocation();
  if (status === 'checking') return <PageFallback />;
  if (status !== 'authenticated') {
    if (signedOutByUser) return <Navigate to="/login" replace />;
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return <Outlet />;
}

export function RequireGuest() {
  const { status, user } = useSelector(selectAuth);
  if (status === 'checking') return <PageFallback />;
  if (status === 'authenticated') return <Navigate to={user.role === 'super_admin' ? '/admin' : '/dashboard'} replace />;
  return <Outlet />;
}

/** Renders a 403 page (keeps the typed URL) when the role does not match. */
export function RequireRole({ role }) {
  const user = useSelector((s) => s.auth.user);
  if (user?.role !== role) return <ForbiddenPage />;
  return <Outlet />;
}

/** Landing page: signed-in users go straight to their dashboard. */
export function RedirectIfAuthenticated() {
  const { status } = useSelector(selectAuth);
  if (status === 'checking') return <PageFallback />;
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
