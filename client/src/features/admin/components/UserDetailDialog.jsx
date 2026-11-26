import { Link } from 'react-router';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { formatDateTime, formatRelativeTime } from '../../../shared/lib/format.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { Dialog, DialogActions } from '../../../shared/ui/Dialog.jsx';
import { Spinner } from '../../../shared/ui/Spinner.jsx';
import {
  DRIVE_STATUS_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  STORAGE_SCOPE_LABELS,
} from '../adminLabels.js';
import { useAdminUser } from '../hooks/useAdmin.js';
import styles from '../pages/AdminPages.module.css';

/** A user and the Google ADDRESSES they linked. The API offers nothing about their files. */
export function UserDetailDialog({ userId, onClose }) {
  const detail = useAdminUser(userId);
  const user = detail.data?.user;

  return (
    <Dialog open title={user ? user.displayName : 'ข้อมูลผู้ใช้'} onClose={onClose}>
      {detail.isPending && <Spinner label="กำลังโหลด…" />}
      {detail.isError && <Alert>{getErrorMessage(detail.error)}</Alert>}
      {user && (
        <>
          <dl className={styles.facts}>
            <dt>อีเมล</dt>
            <dd>{user.email}</dd>
            <dt>สิทธิ์</dt>
            <dd>{ROLE_LABELS[user.role]}</dd>
            <dt>สถานะ</dt>
            <dd>{STATUS_LABELS[user.status]}</dd>
            <dt>สมัครเมื่อ</dt>
            <dd>{formatDateTime(user.createdAt)}</dd>
            <dt>เข้าระบบล่าสุด</dt>
            <dd>{formatRelativeTime(user.lastLoginAt)}</dd>
          </dl>

          <h3 className={styles.subheading}>
            บัญชี Google Drive ที่เชื่อม ({detail.data.driveAccounts.length})
          </h3>
          <ul className={styles.driveList}>
            {detail.data.driveAccounts.map((account) => (
              <li key={account.id}>
                <strong>{account.email}</strong>
                <div className={styles.muted}>
                  {DRIVE_STATUS_LABELS[account.status]} ·{' '}
                  {STORAGE_SCOPE_LABELS[account.storageScope] ?? '—'} ·{' '}
                  {account.fileCount.toLocaleString('th-TH')} ไฟล์ · ซิงค์ล่าสุด{' '}
                  {formatRelativeTime(account.lastSyncedAt)}
                </div>
              </li>
            ))}
          </ul>
          <p className={styles.note}>เพื่อความเป็นส่วนตัวของผู้ใช้ ผู้ดูแลระบบไม่สามารถดูชื่อหรือเนื้อหาไฟล์ได้</p>
        </>
      )}
      <DialogActions>
        {user && <Link to={`/admin/activity?userId=${user.id}`}>ดูประวัติการใช้งาน</Link>}
        <Button onClick={onClose}>ปิด</Button>
      </DialogActions>
    </Dialog>
  );
}
