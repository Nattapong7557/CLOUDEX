import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { notificationsApi } from '../api/notificationsApi.js';
import { NotificationBell } from './NotificationBell.jsx';

const REAUTH = {
  id: 'n1',
  type: 'reauth_required',
  title: 'ต้องเชื่อมบัญชี Google ใหม่',
  body: 'สิทธิ์เข้าถึง work.demo@gmail.com หมดอายุ',
  link: '/drives',
  read: false,
  createdAt: new Date().toISOString(),
};

describe('NotificationBell', () => {
  it('shows the unread count and opens the linked page, marking it read', async () => {
    vi.spyOn(notificationsApi, 'list').mockResolvedValue({ items: [REAUTH], unreadCount: 1 });
    const markRead = vi.spyOn(notificationsApi, 'markRead').mockResolvedValue(undefined);
    const user = userEvent.setup();
    const { router } = renderWithProviders(
      [
        { path: '/', element: <NotificationBell /> },
        { path: '/drives', element: <p>drives page</p> },
      ],
      { initialPath: '/' },
    );

    const bell = await screen.findByRole('button', { name: 'การแจ้งเตือน (ยังไม่อ่าน 1)' });
    await user.click(bell);
    await user.click(screen.getByRole('button', { name: /ต้องเชื่อมบัญชี Google ใหม่/ }));

    await waitFor(() => expect(markRead.mock.calls[0][0]).toBe('n1'));
    expect(router.state.location.pathname).toBe('/drives');
  });

  it('marks everything read in one click', async () => {
    vi.spyOn(notificationsApi, 'list').mockResolvedValue({ items: [REAUTH], unreadCount: 1 });
    const markAll = vi.spyOn(notificationsApi, 'markAllRead').mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderWithProviders([{ path: '/', element: <NotificationBell /> }]);

    await user.click(await screen.findByRole('button', { name: /การแจ้งเตือน/ }));
    await user.click(screen.getByRole('button', { name: 'อ่านทั้งหมด' }));

    await waitFor(() => expect(markAll).toHaveBeenCalled());
  });
});
