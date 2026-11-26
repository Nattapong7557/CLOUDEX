import { Link, useSearchParams } from 'react-router';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { formatBytes } from '../../../shared/lib/format.js';
import { Button } from '../../../shared/ui/Button.jsx';
import { EmptyState } from '../../../shared/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { ProgressBar } from '../../../shared/ui/ProgressBar.jsx';
import { useDriveAccounts } from '../../drives/hooks/useDrives.js';
import { DropZone } from '../components/DropZone.jsx';
import { useUploadQueue } from '../hooks/useUploadQueue.js';
import styles from './UploadPage.module.css';

const STATUS_LABELS = {
  queued: 'รอคิว',
  uploading: 'กำลังอัปโหลด',
  done: 'อัปโหลดสำเร็จ',
  failed: 'ไม่สำเร็จ',
  cancelled: 'ยกเลิกแล้ว',
};

/**
 * Upload to one chosen Google Drive. Arriving from a folder page (`?accountId=…&folderId=…`)
 * pre-selects that account and folder; otherwise files go to the top of My Drive.
 */
export function UploadPage() {
  useDocumentTitle('Upload Files');
  const accounts = useDriveAccounts();
  const [params, setParams] = useSearchParams();
  const { items, queue } = useUploadQueue();

  const usable = accounts.data?.filter((account) => account.status === 'active') ?? [];
  const accountId = params.get('accountId') ?? usable[0]?.id;
  const folderId = params.get('folderId') ?? undefined;
  const folderName = params.get('folderName') ?? 'My Drive';
  const account = usable.find((a) => a.id === accountId);

  const chooseAccount = (id) => setParams({ accountId: id }, { replace: true }); // resets folder

  if (accounts.isPending) return <FullPageSpinner />;
  if (usable.length === 0) {
    return (
      <>
        <PageHeader title="Upload Files" />
        <EmptyState
          icon="upload"
          title="ยังไม่มีบัญชีที่พร้อมรับไฟล์"
          description="เชื่อม Google Drive ก่อน หรือเชื่อมต่อบัญชีเดิมใหม่"
          action={<Link to="/drives">ไปที่ My Drives</Link>}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Upload Files"
        description="ไฟล์จะถูกส่งตรงไปยัง Google Drive ที่เลือก โดยไม่ถูกเก็บไว้ที่เซิร์ฟเวอร์ CLOUDEX"
      />

      <div className={styles.target}>
        <label className={styles.field}>
          <span>อัปโหลดไปที่บัญชี</span>
          <select value={accountId} onChange={(event) => chooseAccount(event.target.value)}>
            {usable.map((option) => (
              <option key={option.id} value={option.id}>
                {option.email}
                {option.quota.limitBytes &&
                  ` — ว่าง ${formatBytes(option.quota.limitBytes - option.quota.usedBytes)}`}
              </option>
            ))}
          </select>
        </label>
        <p className={styles.folder}>
          โฟลเดอร์ปลายทาง: <strong>{folderName}</strong>
          {folderId && (
            <>
              {' '}
              (
              <button type="button" onClick={() => chooseAccount(accountId)}>
                เปลี่ยนเป็น My Drive
              </button>
              )
            </>
          )}
        </p>
      </div>

      <DropZone
        onFiles={(files) => queue.enqueue(files, { accountId, parentId: folderId })}
        disabled={!account}
      />

      {items.length > 0 && (
        <section aria-labelledby="upload-list" className={styles.list}>
          <div className={styles.listHeader}>
            <h2 id="upload-list" className={styles.listTitle}>
              รายการอัปโหลด
            </h2>
            <Button variant="ghost" onClick={() => queue.clearFinished()}>
              ล้างรายการที่เสร็จแล้ว
            </Button>
          </div>
          <ul>
            {items.map((item) => (
              <li key={item.id} className={styles.item}>
                <div className={styles.itemMain}>
                  <p className={styles.fileName}>{item.file.name}</p>
                  <p className={`${styles.status} ${styles[item.status]}`} aria-live="polite">
                    {STATUS_LABELS[item.status]}
                    {item.status === 'uploading' && ` ${Math.round(item.progress * 100)}%`}
                    {item.status === 'failed' && ` — ${getErrorMessage(item.error)}`}
                    {' · '}
                    {formatBytes(item.file.size)}
                  </p>
                  {(item.status === 'uploading' || item.status === 'done') && (
                    <ProgressBar
                      value={Math.round(item.progress * 100)}
                      label={`ความคืบหน้าการอัปโหลด ${item.file.name}`}
                    />
                  )}
                </div>
                {['queued', 'uploading'].includes(item.status) && (
                  <Button variant="ghost" onClick={() => queue.cancel(item.id)}>
                    ยกเลิก
                  </Button>
                )}
                {item.status === 'failed' && (
                  <Button variant="secondary" onClick={() => queue.retry(item.id)}>
                    ลองใหม่
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
