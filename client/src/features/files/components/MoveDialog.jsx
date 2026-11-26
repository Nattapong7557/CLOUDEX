import { useState } from 'react';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { Dialog, DialogActions } from '../../../shared/ui/Dialog.jsx';
import { Icon } from '../../../shared/ui/Icon.jsx';
import { Spinner } from '../../../shared/ui/Spinner.jsx';
import { useUpdateFile } from '../hooks/useFileOperations.js';
import { allItems, useFolder } from '../hooks/useFiles.js';
import styles from './MoveDialog.module.css';

/**
 * Folder picker for "move": browse the file's own account (Drive cannot move files between
 * accounts) and pick a destination.
 *
 * @param {{ file: import('../api/filesApi.js').DriveFileItem, onClose: () => void }} props
 */
export function MoveDialog({ file, onClose }) {
  const [folderId, setFolderId] = useState(undefined); // undefined = top of My Drive
  const folder = useFolder({ accountId: file.account.id, folderId });
  const updateFile = useUpdateFile();
  const page = folder.data?.pages[0];

  // Hide the folder being moved — it cannot go inside itself (the server checks deeper levels).
  const subfolders = allItems(folder.data).filter((item) => item.isFolder && item.id !== file.id);
  const destinationId = page?.folder.isRoot ? 'root' : page?.folder.googleFileId;
  // The file is listed in this folder → it already lives here.
  const alreadyHere = allItems(folder.data).some((item) => item.id === file.id);

  const move = () =>
    updateFile.mutate(
      { fileId: file.id, changes: { parentId: destinationId } },
      { onSuccess: onClose },
    );

  return (
    <Dialog open title={`ย้าย "${file.name}"`} onClose={onClose} dismissible={!updateFile.isPending}>
      {page && (
        <nav aria-label="ตำแหน่งปลายทาง" className={styles.path}>
          {page.breadcrumb.map((crumb, index) => (
            <button
              key={crumb.googleFileId}
              type="button"
              onClick={() => setFolderId(index === 0 ? undefined : crumb.googleFileId)}
              aria-current={index === page.breadcrumb.length - 1 ? 'location' : undefined}
            >
              {crumb.name}
            </button>
          ))}
        </nav>
      )}

      <div className={styles.list}>
        {folder.isPending && <Spinner label="กำลังโหลดโฟลเดอร์…" />}
        {folder.isError && <Alert>{getErrorMessage(folder.error)}</Alert>}
        {folder.isSuccess && subfolders.length === 0 && (
          <p className={styles.empty}>ไม่มีโฟลเดอร์ย่อย</p>
        )}
        <ul>
          {subfolders.map((sub) => (
            <li key={sub.id}>
              <button type="button" onClick={() => setFolderId(sub.googleFileId)}>
                <Icon name="folder" />
                {sub.name}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {updateFile.isError && <Alert>{getErrorMessage(updateFile.error)}</Alert>}
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={updateFile.isPending}>
          ยกเลิก
        </Button>
        <Button
          onClick={move}
          loading={updateFile.isPending}
          disabled={!page || alreadyHere}
          title={alreadyHere ? 'ไฟล์อยู่ในโฟลเดอร์นี้อยู่แล้ว' : undefined}
        >
          ย้ายมาที่ "{page?.folder.name ?? '…'}"
        </Button>
      </DialogActions>
    </Dialog>
  );
}
