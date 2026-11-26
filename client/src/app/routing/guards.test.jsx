import { screen } from '@testing-library/react';

import { authKeys } from '../../features/auth/hooks/useAuth.js';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { RedirectIfAuthenticated, RequireAuth, RequireRole } from './guards.jsx';
import { QueryClient } from '@tanstack/react-query';

const CUSTOMER = { id: 'u1', displayName: 'Somchai', role: 'customer' };
const ADMIN = { id: 'u2', displayName: 'Admin', role: 'admin' };

/** A cache pre-filled with the "current user", so guards resolve without any network call. */
function cacheWithUser(user) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(authKeys.currentUser, user);
  return queryClient;
}

const routes = [
  { path: '/login', element: <p>login page</p> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <p>dashboard</p> },
      {
        element: <RequireRole roles={['admin']} />,
        children: [{ path: '/admin', element: <p>admin area</p> }],
      },
    ],
  },
];

describe('route guards', () => {
  it('RequireAuth sends anonymous visitors to /login', async () => {
    renderWithProviders(routes, { initialPath: '/', queryClient: cacheWithUser(null) });
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('RequireAuth remembers where the visitor wanted to go', async () => {
    const { router } = renderWithProviders(routes, {
      initialPath: '/admin?tab=users',
      queryClient: cacheWithUser(null),
    });
    await screen.findByText('login page');
    expect(router.state.location.state).toEqual({ from: '/admin?tab=users' });
  });

  it('RequireAuth renders the page for a logged-in user', async () => {
    renderWithProviders(routes, { initialPath: '/', queryClient: cacheWithUser(CUSTOMER) });
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
  });

  it('RequireRole keeps customers out of admin pages', async () => {
    renderWithProviders(routes, { initialPath: '/admin', queryClient: cacheWithUser(CUSTOMER) });
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
    expect(screen.queryByText('admin area')).not.toBeInTheDocument();
  });

  it('RequireRole lets admins in', async () => {
    renderWithProviders(routes, { initialPath: '/admin', queryClient: cacheWithUser(ADMIN) });
    expect(await screen.findByText('admin area')).toBeInTheDocument();
  });

  it('RedirectIfAuthenticated returns a user who just logged in to the page they wanted', async () => {
    renderWithProviders(
      [
        { path: '/drives', element: <p>drives page</p> },
        {
          element: <RedirectIfAuthenticated />,
          children: [{ path: '/login', element: <p>login</p> }],
        },
      ],
      {
        // Arrived at /login via RequireAuth, which stored the original destination.
        initialPath: { pathname: '/login', state: { from: '/drives' } },
        queryClient: cacheWithUser(CUSTOMER),
      },
    );
    expect(await screen.findByText('drives page')).toBeInTheDocument();
  });

  it('RedirectIfAuthenticated sends logged-in users away from /login', async () => {
    renderWithProviders(
      [
        { path: '/', element: <p>dashboard</p> },
        {
          element: <RedirectIfAuthenticated />,
          children: [{ path: '/login', element: <p>login</p> }],
        },
      ],
      { initialPath: '/login', queryClient: cacheWithUser(CUSTOMER) },
    );
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
  });
});
