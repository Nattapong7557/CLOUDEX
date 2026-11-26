import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { syncApi } from '../api/syncApi.js';
import { SyncStatusPage } from './SyncStatusPage.jsx';

const run = (overrides) => ({
  id: 'r1',
  accountId: 'a1',
  trigger: 'scheduled',
  status: 'succeeded',
  itemsChanged: 12,
  error: null,
  startedAt: '2026-11-26T08:00:00.000Z',
  finishedAt: '2026-11-26T08:00:05.000Z',
  ...overrides,
});

const HEALTHY = {
  accountId: 'a1',
  email: 'work.demo@gmail.com',
  accountStatus: 'active',
  isSyncing: false,
  lastSyncedAt: '2026-11-26T08:00:05.000Z',
  fileCount: 1248,
  lastRun: run(),
};
const BROKEN = {
  accountId: 'a2',
  email: 'personal.demo@gmail.com',
  accountStatus: 'reauth_required',
  isSyncing: false,
  lastSyncedAt: null,
  fileCount: 0,
  lastRun: run({ id: 'r2', accountId: 'a2', status: 'failed', error: 'GOOGLE_REAUTH_REQUIRED' }),
};

const renderPage = () =>
  renderWithProviders([{ path: '/sync', element: <SyncStatusPage /> }], { initialPath: '/sync' });

describe('SyncStatusPage', () => {
  it('shows each account with its health, file count and the sync history', async () => {
    vi.spyOn(syncApi, 'status').mockResolvedValue({
      accounts: [HEALTHY, BROKEN],
      recentRuns: [HEALTHY.lastRun, BROKEN.lastRun],
    });
    renderPage();

    expect(await screen.findByText('ข้อมูลเป็นปัจจุบัน')).toBeInTheDocument();
    expect(screen.getByText('1,248')).toBeInTheDocument();
    expect(screen.getAllByText('ต้องเชื่อมบัญชีใหม่').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'ไปเชื่อมต่อใหม่' })).toHaveAttribute('href', '/drives');

    const history = screen.getByRole('table');
    expect(within(history).getAllByText('อัตโนมัติ')).toHaveLength(2);
    expect(within(history).getByText('สำเร็จ')).toBeInTheDocument();
    expect(within(history).getByText('ไม่สำเร็จ — ต้องเชื่อมบัญชีใหม่')).toBeInTheDocument();
  });

  it('starts a sync for one account and polls until it finishes', async () => {
    const user = userEvent.setup();
    const status = vi
      .spyOn(syncApi, 'status')
      .mockResolvedValueOnce({ accounts: [HEALTHY], recentRuns: [] })
      .mockResolvedValueOnce({
        accounts: [{ ...HEALTHY, isSyncing: true, lastRun: run({ status: 'running' }) }],
        recentRuns: [],
      })
      .mockResolvedValue({ accounts: [HEALTHY], recentRuns: [] });
    const syncAccount = vi.spyOn(syncApi, 'syncAccount').mockResolvedValue(['a1']);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'ซิงค์บัญชีนี้' }));

    expect(syncAccount).toHaveBeenCalledWith('a1');
    expect(await screen.findAllByText('กำลังซิงค์…')).not.toHaveLength(0);
    await waitFor(() => expect(status.mock.calls.length).toBeGreaterThanOrEqual(3), {
      timeout: 5000,
    });
  });

  it('invites the user to link a Drive when there is nothing to sync', async () => {
    vi.spyOn(syncApi, 'status').mockResolvedValue({ accounts: [], recentRuns: [] });
    renderPage();

    expect(await screen.findByText('ยังไม่มีบัญชีให้ซิงค์')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync' })).toBeDisabled();
  });
});
