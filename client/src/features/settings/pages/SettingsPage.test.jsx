import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '../../../shared/api/ApiError.js';
import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { authKeys } from '../../auth/hooks/useAuth.js';
import { settingsApi } from '../api/settingsApi.js';
import { SettingsPage } from './SettingsPage.jsx';

const SETTINGS = {
  autoSyncIntervalMinutes: 15,
  notificationPrefs: {
    sync_failed: true,
    reauth_required: true,
    storage_almost_full: true,
    upload_succeeded: true,
    upload_failed: true,
  },
};

function renderPage() {
  vi.spyOn(settingsApi, 'get').mockResolvedValue(SETTINGS);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(authKeys.currentUser, {
    id: 'u1',
    email: 'somchai@example.com',
    displayName: 'Somchai',
    role: 'customer',
  });
  renderWithProviders([{ path: '/', element: <SettingsPage /> }], { queryClient });
  return { user: userEvent.setup(), queryClient };
}

describe('SettingsPage', () => {
  it('saves the auto-sync interval as soon as it changes', async () => {
    const update = vi
      .spyOn(settingsApi, 'update')
      .mockResolvedValue({ ...SETTINGS, autoSyncIntervalMinutes: 60 });
    const { user } = renderPage();

    await user.selectOptions(await screen.findByLabelText('ความถี่'), '60');

    await waitFor(() => expect(update.mock.calls[0][0]).toEqual({ autoSyncIntervalMinutes: 60 }));
    expect(await screen.findAllByText('บันทึกแล้ว')).not.toHaveLength(0);
  });

  it('sends only the toggled notification type', async () => {
    const update = vi.spyOn(settingsApi, 'update').mockResolvedValue(SETTINGS);
    const { user } = renderPage();

    await user.click(await screen.findByRole('checkbox', { name: 'อัปโหลดสำเร็จ' }));

    await waitFor(() =>
      expect(update.mock.calls[0][0]).toEqual({ notificationPrefs: { upload_succeeded: false } }),
    );
  });

  it('updates the display name everywhere (shared user cache)', async () => {
    vi.spyOn(settingsApi, 'updateProfile').mockResolvedValue({
      id: 'u1',
      email: 'somchai@example.com',
      displayName: 'สมชาย',
      role: 'customer',
    });
    const { user, queryClient } = renderPage();

    const name = await screen.findByLabelText('ชื่อที่แสดง');
    await user.clear(name);
    await user.type(name, 'สมชาย');
    await user.click(screen.getByRole('button', { name: 'บันทึกโปรไฟล์' }));

    await waitFor(() =>
      expect(queryClient.getQueryData(authKeys.currentUser).displayName).toBe('สมชาย'),
    );
  });

  it('shows a wrong current password under its field', async () => {
    vi.spyOn(settingsApi, 'changePassword').mockRejectedValue(
      new ApiError({ status: 400, code: 'CURRENT_PASSWORD_INCORRECT', message: 'x' }),
    );
    const { user } = renderPage();

    await user.type(await screen.findByLabelText('รหัสผ่านปัจจุบัน'), 'wrong password');
    await user.type(screen.getByLabelText('รหัสผ่านใหม่'), 'a brand new passphrase');
    await user.type(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), 'a brand new passphrase');
    await user.click(screen.getByRole('button', { name: 'เปลี่ยนรหัสผ่าน' }));

    expect(await screen.findByText('รหัสผ่านปัจจุบันไม่ถูกต้อง')).toBeInTheDocument();
  });
});
