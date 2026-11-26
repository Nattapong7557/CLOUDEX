import { Navigate, Outlet, useLocation } from 'react-router';

import { useCurrentUser } from '../../features/auth/hooks/useAuth.js';
import { resolvePostLoginPath } from '../../features/auth/safeRedirect.js';
import { FullPageSpinner } from '../../shared/ui/FullPageSpinner.jsx';

/**
 * Route guards decide what a visitor may SEE. They are a UX layer only — real protection is on
 * the server, which checks the session and role on every API call. Hiding a page in React does
 * not protect data; the API refusing to return it does.
 */

/** Renders child routes only for logged-in users; others go to /login and come back afterwards. */
export function RequireAuth() {
  const { data: user, isPending } = useCurrentUser();
  const location = useLocation();

  if (isPending) return <FullPageSpinner />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

/**
 * Renders child routes only for the given roles. Must be nested inside RequireAuth.
 * @param {{ roles: Array<'customer'|'admin'>, fallback?: string }} props
 */
export function RequireRole({ roles, fallback = '/' }) {
  const { data: user } = useCurrentUser();
  if (!user || !roles.includes(user.role)) return <Navigate to={fallback} replace />;
  return <Outlet />;
}

/**
 * Login/register pages make no sense when already logged in. This is also THE place that moves the
 * user on after a successful login: as soon as the cache holds a user, the visitor is sent to the
 * page RequireAuth originally stopped them at (or the dashboard).
 */
export function RedirectIfAuthenticated() {
  const { data: user, isPending } = useCurrentUser();
  const location = useLocation();

  if (isPending) return <FullPageSpinner />;
  if (user) return <Navigate to={resolvePostLoginPath(location.state?.from)} replace />;
  return <Outlet />;
}
