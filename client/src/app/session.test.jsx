import { QueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react';

import { authApi } from '../features/auth/api/authApi.js';
import { authKeys } from '../features/auth/hooks/useAuth.js';
import { ApiError } from '../shared/api/ApiError.js';
import { renderWithProviders } from '../test/renderWithProviders.jsx';
import { RequireAuth } from './routing/guards.jsx';
import { endSession } from './session.js';

const UNAUTHORIZED = new ApiError({
  status: 401,
  code: 'UNAUTHORIZED',
  message: 'Authentication required',
});

const newQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe('endSession', () => {
  it('lets a first-time visitor (no session at all) reach /login instead of spinning forever', async () => {
    // What the HTTP client does on a first visit: GET /auth/me → 401 → POST /auth/refresh → 401
    // → the session-expired handler runs WHILE the /auth/me query is still in flight.
    const queryClient = newQueryClient();
    vi.spyOn(authApi, 'me').mockImplementation(async () => {
      endSession(queryClient);
      throw UNAUTHORIZED;
    });

    renderWithProviders(
      [
        { path: '/login', element: <p>login page</p> },
        { element: <RequireAuth />, children: [{ path: '/', element: <p>dashboard</p> }] },
      ],
      { initialPath: '/', queryClient },
    );

    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it("wipes every other cached response so the next person never sees the previous user's data", () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(authKeys.currentUser, { id: 'u1', role: 'customer' });
    queryClient.setQueryData(['files', 'list'], [{ id: 'f1', name: 'secret.pdf' }]);
    queryClient.setQueryData(['google-accounts'], [{ id: 'a1' }]);

    endSession(queryClient);

    expect(queryClient.getQueryData(authKeys.currentUser)).toBeNull();
    expect(queryClient.getQueryData(['files', 'list'])).toBeUndefined();
    expect(queryClient.getQueryData(['google-accounts'])).toBeUndefined();
  });
});
