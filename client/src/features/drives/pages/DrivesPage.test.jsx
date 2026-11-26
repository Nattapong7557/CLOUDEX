import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '../../../shared/api/ApiError.js';
import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { drivesApi } from '../api/drivesApi.js';
import { DrivesPage } from './DrivesPage.jsx';

const GB = 1024 ** 3;
const ACTIVE = {
  id: 'a1',
  email: 'work.demo@gmail.com',
  displayName: 'Work',
  status: 'active',
  quota: { scope: 'personal', usedBytes: 11.2 * GB, limitBytes: 15 * GB },
  lastSyncedAt: null,
  connectedAt: '2026-11-20T08:00:00.000Z',
};
const NEEDS_REAUTH = {
  ...ACTIVE,
  id: 'a2',
  email: 'personal.demo@gmail.com',
  status: 'reauth_required',
  quota: { scope: 'personal', usedBytes: 7 * GB, limitBytes: 15 * GB },
};
const UNIVERSITY = {
  ...ACTIVE,
  id: 'a3',
  email: 'student@university.ac.th',
  quota: { scope: 'organization', usedBytes: 3 * GB, limitBytes: null },
};

const renderPage = (path = '/drives') =>
  renderWithProviders([{ path: '/drives', element: <DrivesPage /> }], { initialPath: path });

describe('DrivesPage', () => {
  it('lists linked accounts with status and storage usage', async () => {
    vi.spyOn(drivesApi, 'list').mockResolvedValue([ACTIVE, NEEDS_REAUTH]);
    renderPage();

    const work = await screen.findByRole('article', { name: 'บัญชี work.demo@gmail.com' });
    expect(within(work).getByText('เชื่อมต่อแล้ว')).toBeInTheDocument();
    expect(within(work).getByText('ใช้ไป 11.2 GB จาก 15 GB')).toBeInTheDocument();
    expect(within(work).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');

    const personal = screen.getByRole('article', { name: 'บัญชี personal.demo@gmail.com' });
    expect(within(personal).getByText('ต้องเชื่อมต่อใหม่')).toBeInTheDocument();
    expect(within(personal).getByRole('button', { name: 'เชื่อมต่อใหม่' })).toBeInTheDocument();
    expect(within(work).queryByRole('button', { name: 'เชื่อมต่อใหม่' })).not.toBeInTheDocument();
  });

  it("shows an organization account's own Drive usage without a misleading percentage", async () => {
    vi.spyOn(drivesApi, 'list').mockResolvedValue([UNIVERSITY]);
    renderPage();

    const card = await screen.findByRole('article', { name: 'บัญชี student@university.ac.th' });
    expect(within(card).getByText('ใช้ไป 3 GB ใน Drive · พื้นที่ร่วมขององค์กร')).toBeInTheDocument();
    expect(within(card).queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('shows an empty state when nothing is linked', async () => {
    vi.spyOn(drivesApi, 'list').mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('ยังไม่ได้เชื่อมบัญชี Google Drive')).toBeInTheDocument();
  });

  it('explains why a connection failed after returning from Google', async () => {
    vi.spyOn(drivesApi, 'list').mockResolvedValue([]);
    renderPage('/drives?connect=error&reason=DRIVE_PERMISSION_DENIED');

    expect(await screen.findByRole('alert')).toHaveTextContent('ต้องได้รับสิทธิ์เข้าถึง Google Drive');
  });

  it('confirms success after returning from Google', async () => {
    vi.spyOn(drivesApi, 'list').mockResolvedValue([ACTIVE]);
    renderPage('/drives?connect=success');

    expect(await screen.findByRole('status')).toHaveTextContent('เชื่อมบัญชี Google Drive สำเร็จ');
  });

  it('asks for confirmation before disconnecting, then removes the account', async () => {
    const user = userEvent.setup();
    vi.spyOn(drivesApi, 'list').mockResolvedValueOnce([ACTIVE]).mockResolvedValue([]);
    const disconnect = vi.spyOn(drivesApi, 'disconnect').mockResolvedValue(undefined);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'ยกเลิกการเชื่อมต่อ' }));
    const dialog = screen.getByRole('dialog', { name: 'ยกเลิกการเชื่อมต่อบัญชีนี้?' });
    expect(within(dialog).getByText('work.demo@gmail.com')).toBeInTheDocument();
    expect(disconnect).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'ยกเลิกการเชื่อมต่อ' }));

    await waitFor(() => expect(disconnect.mock.calls[0][0]).toBe('a1'));
    expect(await screen.findByText('ยังไม่ได้เชื่อมบัญชี Google Drive')).toBeInTheDocument();
  });

  it('shows a load error in Thai', async () => {
    vi.spyOn(drivesApi, 'list').mockRejectedValue(
      new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'offline' }),
    );
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
  });
});
