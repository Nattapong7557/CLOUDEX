import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '../../../shared/api/ApiError.js';
import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { authKeys } from '../../auth/hooks/useAuth.js';
import { adminApi } from '../api/adminApi.js';
import { AdminUsersPage } from './AdminUsersPage.jsx';

const ME = {
  id: 'admin-1',
  email: 'admin@cloudex.local',
  displayName: 'CLOUDEX Admin',
  role: 'admin',
  status: 'active',
  driveAccounts: 0,
  lastLoginAt: null,
  createdAt: '2026-11-01T00:00:00.000Z',
};
const SOMCHAI = {
  ...ME,
  id: 'user-2',
  email: 'somchai@example.com',
  displayName: 'Somchai',
  role: 'customer',
  driveAccounts: 2,
};

function renderPage(path = '/admin/users') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(authKeys.currentUser, ME);
  const utils = renderWithProviders([{ path: '/admin/users', element: <AdminUsersPage /> }], {
    initialPath: path,
    queryClient,
  });
  return { ...utils, user: userEvent.setup() };
}

const rowFor = async (text) => (await screen.findByText(text)).closest('tr');

describe('AdminUsersPage', () => {
  it('never offers actions against the admin themselves', async () => {
    vi.spyOn(adminApi, 'listUsers').mockResolvedValue({ items: [ME, SOMCHAI], nextCursor: null });
    renderPage();

    const myRow = await rowFor('CLOUDEX Admin');
    expect(within(myRow).getByText('(คุณ)', { exact: false })).toBeInTheDocument();
    expect(within(myRow).queryByRole('button', { name: 'ระงับ' })).not.toBeInTheDocument();

    const otherRow = await rowFor('Somchai');
    expect(within(otherRow).getByRole('button', { name: 'ระงับ' })).toBeInTheDocument();
  });

  it('suspends a user only after confirmation', async () => {
    vi.spyOn(adminApi, 'listUsers').mockResolvedValue({ items: [ME, SOMCHAI], nextCursor: null });
    const update = vi
      .spyOn(adminApi, 'updateUser')
      .mockResolvedValue({ user: SOMCHAI, driveAccounts: [] });
    const { user } = renderPage();

    await user.click(within(await rowFor('Somchai')).getByRole('button', { name: 'ระงับ' }));
    expect(update).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: 'ระงับผู้ใช้นี้?' });
    await user.click(within(dialog).getByRole('button', { name: 'ระงับ' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('user-2', { status: 'suspended' }));
  });

  it('shows the server refusal (e.g. last admin) inside the dialog', async () => {
    vi.spyOn(adminApi, 'listUsers').mockResolvedValue({
      items: [ME, { ...SOMCHAI, role: 'admin' }],
      nextCursor: null,
    });
    vi.spyOn(adminApi, 'updateUser').mockRejectedValue(
      new ApiError({ status: 409, code: 'LAST_ADMIN', message: 'x' }),
    );
    const { user } = renderPage();

    await user.click(within(await rowFor('Somchai')).getByRole('button', { name: 'ลดสิทธิ์' }));
    const dialog = screen.getByRole('dialog', { name: 'ลดสิทธิ์เป็นผู้ใช้ทั่วไป?' });
    await user.click(within(dialog).getByRole('button', { name: 'ลดสิทธิ์' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('ผู้ดูแลระบบ');
  });

  it('opens a privacy-respecting detail view of the linked Drives', async () => {
    vi.spyOn(adminApi, 'listUsers').mockResolvedValue({ items: [SOMCHAI], nextCursor: null });
    vi.spyOn(adminApi, 'getUser').mockResolvedValue({
      user: SOMCHAI,
      driveAccounts: [
        {
          id: 'g1',
          email: 'somchai.drive@gmail.com',
          status: 'active',
          storageScope: 'personal',
          fileCount: 42,
          lastSyncedAt: null,
          connectedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });
    const { user } = renderPage();

    await user.click(within(await rowFor('Somchai')).getByRole('button', { name: 'ดูรายละเอียด' }));

    const dialog = await screen.findByRole('dialog', { name: 'Somchai' });
    expect(await within(dialog).findByText('somchai.drive@gmail.com')).toBeInTheDocument();
    expect(within(dialog).getByText(/42 ไฟล์/)).toBeInTheDocument();
    expect(within(dialog).getByText(/ไม่สามารถดูชื่อหรือเนื้อหาไฟล์ได้/)).toBeInTheDocument();
  });

  it('filters by status through the URL', async () => {
    const list = vi.spyOn(adminApi, 'listUsers').mockResolvedValue({ items: [], nextCursor: null });
    const { user, router } = renderPage();

    await user.selectOptions(await screen.findByLabelText('สถานะ'), 'suspended');

    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'suspended' })),
    );
    expect(router.state.location.search).toBe('?status=suspended');
  });
});
