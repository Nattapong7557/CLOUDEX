import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { RouterProvider } from 'react-router/dom';

import { authKeys } from '../features/auth/hooks/useAuth.js';
import { setSessionExpiredHandler } from '../shared/api/httpClient.js';
import { createQueryClient } from './queryClient.js';
import { createAppRouter } from './router.jsx';

/**
 * Builds the query cache and connects the HTTP layer to it: when a session can no longer be
 * renewed, every user-specific cached response is wiped and the user is marked as logged out —
 * RequireAuth then redirects to /login.
 *
 * Wired synchronously (before the first render) so not even the very first request can fail
 * without the handler in place. Calling it twice (React StrictMode) is harmless.
 */
function createWiredQueryClient() {
  const queryClient = createQueryClient();
  setSessionExpiredHandler(() => {
    queryClient.clear();
    queryClient.setQueryData(authKeys.currentUser, null);
  });
  return queryClient;
}

/** Root component: owns the long-lived singletons (query cache, router). */
export function App() {
  const [queryClient] = useState(createWiredQueryClient);
  const [router] = useState(createAppRouter);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
