import { QueryClient } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';

import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { authKeys } from '../../auth/hooks/useAuth.js';
import { drivesApi } from '../../drives/api/drivesApi.js';
import { dashboardApi } from '../api/dashboardApi.js';
import { DashboardPage } from './DashboardPage.jsx';

const ACCOUNT = {
  id: 'acc-a',
  email: 'work.demo@gmail.com',
  displayName: 'Work',
  status: 'active',
  quota: { scope: 'personal', usedBytes: 5 * 1024 ** 3, limitBytes: 15 * 1024 ** 3 },
  lastSyncedAt: null,
  connectedAt: '2026-11-20T00:00:00.000Z',
};

function renderDashboard({ accounts, summary }) {
  vi.spyOn(drivesApi, 'list').mockResolvedValue(accounts);
  vi.spyOn(dashboardApi, 'summary').mockResolvedValue(summary);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(authKeys.currentUser, {
    id: 'u1',
    displayName: 'Somchai',
    role: 'customer',
  });
  renderWithProviders([{ path: '/', element: <DashboardPage /> }], { queryClient });
}

describe('DashboardPage', () => {
  it('shows headline numbers, file types and recent files', async () => {
    renderDashboard({
      accounts: [ACCOUNT],
      summary: {
        totals: {
          files: 1248,
          folders: 45,
          trashed: 3,
          accounts: 1,
          accountsNeedingAttention: 0,
          storedBytes: 2 * 1024 ** 3,
          lastSyncedAt: new Date().toISOString(),
        },
        byCategory: { folder: { count: 45, bytes: 0 }, pdf: { count: 40, bytes: 1024 } },
        recentFiles: [],
      },
    });

    const stats = await screen.findByRole('region', { name: 'สรุปตัวเลข' });
    expect(within(stats).getByText('1,248')).toBeInTheDocument();
    expect(within(stats).getByText('2 GB')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /PDF/ })).toHaveAttribute('href', '/files?type=pdf');
    expect(screen.queryByRole('link', { name: /โฟลเดอร์/ })).not.toBeInTheDocument();
  });

  it('guides a new user to link their first Drive', async () => {
    renderDashboard({
      accounts: [],
      summary: { totals: {}, byCategory: {}, recentFiles: [] },
    });

    expect(await screen.findByText('ยังไม่ได้เชื่อมบัญชี Google Drive')).toBeInTheDocument();
  });
});
