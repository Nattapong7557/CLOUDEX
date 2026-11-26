import { screen } from '@testing-library/react';

import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { adminApi } from '../api/adminApi.js';
import { AdminActivityPage } from './AdminActivityPage.jsx';

describe('AdminActivityPage', () => {
  it('shows entries in Thai and passes URL filters to the API', async () => {
    const list = vi.spyOn(adminApi, 'listActivity').mockResolvedValue({
      items: [
        {
          id: '9',
          userId: null,
          userEmail: null,
          action: 'auth.login_failed',
          targetType: null,
          targetId: null,
          ip: '127.0.0.1',
          userAgent: 'test',
          metadata: { reason: 'INVALID_CREDENTIALS' },
          createdAt: '2026-11-26T08:00:00.000Z',
        },
      ],
      nextCursor: null,
    });

    renderWithProviders([{ path: '/admin/activity', element: <AdminActivityPage /> }], {
      initialPath: '/admin/activity?action=auth.login_failed&userId=u-1',
    });

    expect(await screen.findByText('เข้าสู่ระบบไม่สำเร็จ', { selector: 'td' })).toBeInTheDocument();
    expect(screen.getByText('เหตุผล: INVALID_CREDENTIALS')).toBeInTheDocument();
    expect(screen.getByText('— (ไม่ระบุ / ถูกลบ)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ล้างตัวกรองผู้ใช้' })).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.login_failed', userId: 'u-1' }),
    );
  });
});
