import { useState } from 'react';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog.jsx';
import { startDownload } from '../api/fileOperationsApi.js';
import { useDeleteFile, useRestoreFile, useTrashFile } from '../hooks/useFileOperations.js';
import { MoveDialog } from './MoveDialog.jsx';
import { PreviewDialog } from './PreviewDialog.jsx';
import { RenameDialog } from './RenameDialog.jsx';

/**
 * Turns a menu choice into behaviour, in ONE place for every file list:
 *  - instant actions run immediately (open, download, restore);
 *  - risky or input-needing actions open the matching dialog.
 *
 * Returns the `onAction` handler for rows plus the dialogs/feedback to render once per list.
 */
export function useFileActions() {
  const [active, setActive] = useState(null); // { action, file }
  const [feedback, setFeedback] = useState(null); // error from an instant action
  const trash = useTrashFile();
  const restore = useRestoreFile();
  const remove = useDeleteFile();

  const close = () => setActive(null);
  const fail = (error) => setFeedback(getErrorMessage(error));

  const onAction = (action, file) => {
    setFeedback(null);
    switch (action) {
      case 'openInGoogle':
        window.open(file.webViewLink, '_blank', 'noopener,noreferrer');
        break;
      case 'download':
        startDownload(file.id).catch(fail);
        break;
      case 'restore':
        restore.mutate(file.id, { onError: fail });
        break;
      default:
        setActive({ action, file });
    }
  };

  const file = active?.file;
  const elements = (
    <>
      {feedback && <Alert>{feedback}</Alert>}

      {active?.action === 'rename' && <RenameDialog file={file} onClose={close} />}
      {active?.action === 'move' && <MoveDialog file={file} onClose={close} />}
      {active?.action === 'preview' && <PreviewDialog file={file} onClose={close} />}

      <ConfirmDialog
        open={active?.action === 'trash'}
        title="ย้ายไปถังขยะ?"
        confirmLabel="ย้ายไปถังขยะ"
        busy={trash.isPending}
        onCancel={() => {
          trash.reset();
          close();
        }}
        onConfirm={() => trash.mutate(file.id, { onSuccess: close })}
      >
        <p>
          <strong>{file?.name}</strong> จะไปอยู่ในถังขยะของ Google Drive กู้คืนได้ภายใน 30 วัน
          {file?.isFolder && ' — ไฟล์ทั้งหมดในโฟลเดอร์นี้จะไปด้วย'}
        </p>
        {trash.isError && <Alert>{getErrorMessage(trash.error)}</Alert>}
      </ConfirmDialog>

      <ConfirmDialog
        open={active?.action === 'deleteForever'}
        title="ลบถาวร?"
        confirmLabel="ลบถาวร"
        busy={remove.isPending}
        onCancel={() => {
          remove.reset();
          close();
        }}
        onConfirm={() => remove.mutate(file.id, { onSuccess: close })}
      >
        <p>
          <strong>{file?.name}</strong> จะถูกลบออกจาก Google Drive อย่างถาวร{' '}
          <strong>กู้คืนไม่ได้อีก</strong>
        </p>
        {remove.isError && <Alert>{getErrorMessage(remove.error)}</Alert>}
      </ConfirmDialog>
    </>
  );

  return { onAction, elements };
}
