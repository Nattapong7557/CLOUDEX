import { hashKey } from '@tanstack/react-query';

import { authKeys } from '../features/auth/hooks/useAuth.js';

const CURRENT_USER_HASH = hashKey(authKeys.currentUser);

/**
 * Ends the session in the client cache: every user-specific response is dropped and the user is
 * marked as logged out, so RequireAuth redirects to /login.
 *
 * Why not `queryClient.clear()`: removing a query from the cache silently cancels its in-flight
 * fetch, and an observer of a cancelled query stays `pending` for ever. On a first visit the
 * handler runs while the `currentUser` query is still in flight (GET /auth/me → 401 → refresh →
 * 401), so clearing it left the route guards on a spinner. The `currentUser` query is therefore
 * kept and set to `null` instead; everything else is removed.
 *
 * @param {import('@tanstack/react-query').QueryClient} queryClient
 */
export function endSession(queryClient) {
  queryClient.removeQueries({ predicate: (query) => query.queryHash !== CURRENT_USER_HASH });
  queryClient.getMutationCache().clear();
  queryClient.setQueryData(authKeys.currentUser, null);
}
