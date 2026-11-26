import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { drivesApi } from '../../drives/api/drivesApi.js';
import { filesApi } from '../api/filesApi.js';
import { AllFilesPage } from './AllFilesPage.jsx';

const ACCOUNTS = [
  { id: 'acc-a', email: 'work.demo@gmail.com', status: 'active', quota: {} },
  { id: 'acc-b', email: 'personal.demo@gmail.com', status: 'active', quota: {} },
];

const file = (overrides) => ({
  id: overrides.name,
  googleFileId: `g-${overrides.name}`,
  account: { id: 'acc-a', email: 'work.demo@gmail.com' },
  mimeType: 'application/pdf',
  category: 'pdf',
  isFolder: false,
  sizeBytes: 1024,
  trashed: false,
  createdTime: '2026-11-01T00:00:00.000Z',
  modifiedTime: '2026-11-25T00:00:00.000Z',
  webViewLink: 'https://drive.google.com/file/d/x/view',
  ...overrides,
});

function renderPage(path = '/files') {
  vi.spyOn(drivesApi, 'list').mockResolvedValue(ACCOUNTS);
  return renderWithProviders([{ path: '/files', element: <AllFilesPage /> }], {
    initialPath: path,
  });
}

describe('AllFilesPage', () => {
  it('shows files from every account with their source account', async () => {
    vi.spyOn(filesApi, 'list').mockResolvedValue({
      items: [
        file({ name: 'budget.xlsx', category: 'spreadsheet' }),
        file({ name: 'notes.pdf', account: { id: 'acc-b', email: 'personal.demo@gmail.com' } }),
      ],
      nextCursor: null,
    });
    renderPage();

    const rows = await screen.findAllByRole('row');
    expect(within(rows[1]).getByText('budget.xlsx')).toBeInTheDocument();
    expect(within(rows[1]).getByText('XLS')).toBeInTheDocument();
    expect(within(rows[1]).getByText('work.demo')).toBeInTheDocument();
    expect(within(rows[2]).getByText('personal.demo')).toBeInTheDocument();
  });

  it('opens files in Google in a new tab, safely', async () => {
    vi.spyOn(filesApi, 'list').mockResolvedValue({
      items: [file({ name: 'a.pdf' })],
      nextCursor: null,
    });
    renderPage();

    const link = await screen.findByRole('link', { name: /a\.pdf/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('links folders to the in-app folder browser', async () => {
    vi.spyOn(filesApi, 'list').mockResolvedValue({
      items: [
        file({ name: 'Projects', category: 'folder', isFolder: true, googleFileId: 'fold-1' }),
      ],
      nextCursor: null,
    });
    renderPage();

    expect(await screen.findByRole('link', { name: 'Projects' })).toHaveAttribute(
      'href',
      '/drives/acc-a/folders/fold-1',
    );
  });

  it('searches after the user stops typing and keeps the search in the URL', async () => {
    const user = userEvent.setup();
    const list = vi
      .spyOn(filesApi, 'list')
      .mockResolvedValue({ items: [file({ name: 'budget.xlsx' })], nextCursor: null });
    const { router } = renderPage();
    await screen.findByText('budget.xlsx');

    await user.type(screen.getByRole('searchbox', { name: 'ค้นหาชื่อไฟล์' }), 'budget');

    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'budget' })),
    );
    expect(router.state.location.search).toBe('?q=budget');
    // Debounced: not one request per keystroke.
    expect(list.mock.calls.filter(([params]) => params.q).length).toBe(1);
  });

  it('starts from filters already in the URL (reload / shared link)', async () => {
    const list = vi.spyOn(filesApi, 'list').mockResolvedValue({ items: [], nextCursor: null });
    renderPage('/files?type=pdf&accountId=acc-b');

    await screen.findByText('ไม่พบไฟล์ที่ตรงกับเงื่อนไข');
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'pdf', accountId: 'acc-b', trashed: false }),
    );
  });

  it('loads the next page on demand using the cursor', async () => {
    const user = userEvent.setup();
    vi.spyOn(filesApi, 'list')
      .mockResolvedValueOnce({ items: [file({ name: 'first.pdf' })], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ items: [file({ name: 'second.pdf' })], nextCursor: null });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'โหลดเพิ่ม' }));

    expect(await screen.findByText('second.pdf')).toBeInTheDocument();
    expect(screen.getByText('first.pdf')).toBeInTheDocument();
    expect(filesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'cursor-2' }));
    expect(screen.queryByRole('button', { name: 'โหลดเพิ่ม' })).not.toBeInTheDocument();
  });
});
