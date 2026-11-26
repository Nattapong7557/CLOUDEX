import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '../../../shared/api/ApiError.js';
import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { drivesApi } from '../../drives/api/drivesApi.js';
import { fileOperationsApi } from '../api/fileOperationsApi.js';
import { filesApi } from '../api/filesApi.js';
import { AllFilesPage } from '../pages/AllFilesPage.jsx';
import { TrashPage } from '../pages/TrashPage.jsx';

const base = {
  googleFileId: 'g',
  account: { id: 'acc-a', email: 'work.demo@gmail.com' },
  category: 'pdf',
  mimeType: 'application/pdf',
  isFolder: false,
  sizeBytes: 10,
  trashed: false,
  createdTime: null,
  modifiedTime: null,
  webViewLink: 'https://drive.google.com/file/d/x/view',
};
const REPORT = { ...base, id: 'f1', name: 'report.pdf' };

function renderList(items, page = <AllFilesPage />, path = '/files') {
  vi.spyOn(drivesApi, 'list').mockResolvedValue([]);
  vi.spyOn(filesApi, 'list').mockResolvedValue({ items, nextCursor: null });
  renderWithProviders([{ path, element: page }], { initialPath: path });
  return userEvent.setup();
}

async function openMenu(user, name) {
  await user.click(await screen.findByRole('button', { name: `การจัดการ ${name}` }));
}

describe('file actions', () => {
  it('offers the right actions for a normal file', async () => {
    const user = renderList([REPORT]);
    await openMenu(user, 'report.pdf');

    const menu = screen.getByRole('list', { name: 'การจัดการ report.pdf' });
    expect(
      within(menu)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['เปิดใน Google', 'ดูตัวอย่าง', 'ดาวน์โหลด', 'เปลี่ยนชื่อ', 'ย้าย', 'ย้ายไปถังขยะ']);
  });

  it('renames through a validated dialog', async () => {
    const update = vi
      .spyOn(fileOperationsApi, 'update')
      .mockResolvedValue({ ...REPORT, name: 'final.pdf' });
    const user = renderList([REPORT]);

    await openMenu(user, 'report.pdf');
    await user.click(screen.getByRole('button', { name: 'เปลี่ยนชื่อ' }));
    const dialog = screen.getByRole('dialog', { name: 'เปลี่ยนชื่อ' });
    const input = within(dialog).getByLabelText('ชื่อใหม่');
    await user.clear(input);
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));
    expect(await within(dialog).findByText('กรุณากรอกชื่อ')).toBeInTheDocument();

    await user.type(input, 'final.pdf');
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('f1', { name: 'final.pdf' }));
  });

  it('asks before moving a file to the trash', async () => {
    const trash = vi
      .spyOn(fileOperationsApi, 'trash')
      .mockResolvedValue({ ...REPORT, trashed: true });
    const user = renderList([REPORT]);

    await openMenu(user, 'report.pdf');
    await user.click(screen.getByRole('button', { name: 'ย้ายไปถังขยะ' }));
    expect(trash).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: 'ย้ายไปถังขยะ?' });
    await user.click(within(dialog).getByRole('button', { name: 'ย้ายไปถังขยะ' }));
    await waitFor(() => expect(trash).toHaveBeenCalledWith('f1'));
  });

  it('in the Trash offers restore and a clearly-worded permanent delete', async () => {
    const remove = vi
      .spyOn(fileOperationsApi, 'remove')
      .mockRejectedValue(
        new ApiError({ status: 409, code: 'DRIVE_PERMISSION_DENIED', message: 'x' }),
      );
    const user = renderList([{ ...REPORT, trashed: true }], <TrashPage />, '/trash');

    await openMenu(user, 'report.pdf');
    expect(screen.getByRole('button', { name: 'กู้คืน' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลบถาวร' }));

    const dialog = screen.getByRole('dialog', { name: 'ลบถาวร?' });
    expect(within(dialog).getByText('กู้คืนไม่ได้อีก')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'ลบถาวร' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Google Drive ไม่อนุญาตให้ทำรายการนี้',
    );
    expect(remove).toHaveBeenCalledWith('f1');
  });
});
