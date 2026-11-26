import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

/**
 * Renders routes inside the same providers the real app uses, with a fresh cache per test and
 * retries disabled so failures surface immediately.
 *
 * @param {import('react-router').RouteObject[]} routes
 * @param {{ initialPath?: string | { pathname: string, state?: unknown }, queryClient?: QueryClient }} [options]
 */
export function renderWithProviders(routes, { initialPath = '/', queryClient } = {}) {
  const client =
    queryClient ??
    new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] });

  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...utils, router, queryClient: client };
}
