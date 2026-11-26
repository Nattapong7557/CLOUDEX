import { screen, within } from '@testing-library/react';

import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { drivesApi } from '../../drives/api/drivesApi.js';
import { filesApi } from '../api/filesApi.js';
import { FolderPage } from './FolderPage.jsx';

describe('FolderPage', () => {
  it('shows the folder with a breadcrumb back to every parent', async () => {
    vi.spyOn(drivesApi, 'list').mockResolvedValue([]);
    const browse = vi.spyOn(filesApi, 'browse').mockResolvedValue({
      account: { id: 'acc-a', email: 'work.demo@gmail.com' },
      folder: { googleFileId: 'y2026', name: '2026', isRoot: false },
      breadcrumb: [
        { googleFileId: 'root-id', name: 'My Drive' },
        { googleFileId: 'projects', name: 'Projects' },
        { googleFileId: 'y2026', name: '2026' },
      ],
      items: [
        {
          id: 'f1',
          googleFileId: 'plan',
          account: { id: 'acc-a', email: 'work.demo@gmail.com' },
          name: 'plan.txt',
          mimeType: 'text/plain',
          category: 'document',
          isFolder: false,
          sizeBytes: 10,
          trashed: false,
          createdTime: null,
          modifiedTime: null,
          webViewLink: null,
        },
      ],
      nextCursor: null,
    });

    renderWithProviders(
      [{ path: '/drives/:accountId/folders/:folderId', element: <FolderPage /> }],
      { initialPath: '/drives/acc-a/folders/y2026' },
    );

    expect(await screen.findByRole('heading', { name: '2026' })).toBeInTheDocument();
    expect(browse).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acc-a', folderId: 'y2026' }),
    );

    const crumbs = within(screen.getByRole('navigation', { name: 'ตำแหน่งโฟลเดอร์' }));
    expect(crumbs.getByRole('link', { name: 'My Drive' })).toHaveAttribute('href', '/drives/acc-a');
    expect(crumbs.getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'href',
      '/drives/acc-a/folders/projects',
    );
    expect(crumbs.getByText('2026')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('plan.txt')).toBeInTheDocument();
  });
});
