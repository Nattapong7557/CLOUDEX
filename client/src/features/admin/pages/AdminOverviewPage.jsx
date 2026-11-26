import { Link } from 'react-router';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { StatCard } from '../../dashboard/components/StatCard.jsx';
import { useAdminStats } from '../hooks/useAdmin.js';
import styles from './AdminPages.module.css';

const n = (value) => value.toLocaleString('th-TH');

/** System health at a glance — numbers only, no user content. */
export function AdminOverviewPage() {
  useDocumentTitle('Admin · Overview');
  const stats = useAdminStats();

  return (
    <>
      <PageHeader title="ภาพรวมระบบ" description="ตัวเลขรวมทั้งระบบ — ผู้ดูแลไม่สามารถเห็นไฟล์ของผู้ใช้" />
      {stats.isPending && <FullPageSpinner />}
      {stats.isError && <Alert>{getErrorMessage(stats.error)}</Alert>}
      {stats.isSuccess && (
        <>
          <section className={styles.stats} aria-label="สถิติระบบ">
            <StatCard
              icon="dashboard"
              label="ผู้ใช้ทั้งหมด"
              value={n(stats.data.users.total)}
              unit={`· ใหม่ 7 วัน ${n(stats.data.users.newLast7Days)}`}
            />
            <StatCard icon="settings" label="ผู้ดูแลระบบ" value={n(stats.data.users.admins)} />
            <StatCard icon="alert" label="ผู้ใช้ที่ถูกระงับ" value={n(stats.data.users.suspended)} />
            <StatCard
              icon="drive"
              label="บัญชี Google Drive"
              value={n(stats.data.driveAccounts.total)}
              hint={
                stats.data.driveAccounts.needingReconnect > 0
                  ? `${stats.data.driveAccounts.needingReconnect} บัญชีต้องเชื่อมต่อใหม่`
                  : undefined
              }
            />
            <StatCard icon="file" label="ไฟล์ทั้งหมดในระบบ" value={n(stats.data.files.total)} />
            <StatCard
              icon="activity"
              label="ซิงค์ล้มเหลว (24 ชม.)"
              value={n(stats.data.security.syncFailuresLast24h)}
            />
            <StatCard
              icon="alert"
              label="เข้าสู่ระบบไม่สำเร็จ (24 ชม.)"
              value={n(stats.data.security.failedLoginsLast24h)}
              hint={
                stats.data.security.failedLoginsLast24h >= 20
                  ? 'สูงผิดปกติ — ตรวจสอบ Activity Log'
                  : undefined
              }
            />
          </section>
          <p className={styles.links}>
            <Link to="/admin/users">จัดการผู้ใช้</Link> ·{' '}
            <Link to="/admin/activity?action=auth.login_failed">ดูการเข้าสู่ระบบที่ไม่สำเร็จ</Link>
          </p>
        </>
      )}
    </>
  );
}
