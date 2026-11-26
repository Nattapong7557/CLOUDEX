import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { formatBytes, formatRelativeTime } from '../../../shared/lib/format.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { EmptyState } from '../../../shared/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { useCurrentUser } from '../../auth/hooks/useAuth.js';
import { ConnectDriveButton } from '../../drives/components/ConnectDriveButton.jsx';
import { DriveAccountCard } from '../../drives/components/DriveAccountCard.jsx';
import { useDriveAccounts } from '../../drives/hooks/useDrives.js';
import { FileTypeIcon } from '../../files/components/FileTypeIcon.jsx';
import { FileTable } from '../../files/components/FileTable.jsx';
import { CATEGORY_META } from '../../files/fileCategories.js';
import { dashboardApi, dashboardKeys } from '../api/dashboardApi.js';
import { StatCard } from '../components/StatCard.jsx';
import styles from './DashboardPage.module.css';

/** Overview of every linked Drive: headline numbers, accounts, file types and recent files. */
export function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { data: user } = useCurrentUser();
  const accounts = useDriveAccounts();
  const summary = useQuery({ queryKey: dashboardKeys.summary, queryFn: dashboardApi.summary });

  const header = (
    <PageHeader
      title={`สวัสดี, ${user.displayName}`}
      description="ภาพรวมทุกบัญชี Google Drive ของคุณในที่เดียว"
    />
  );

  if (accounts.isPending || summary.isPending) {
    return (
      <>
        {header}
        <FullPageSpinner />
      </>
    );
  }
  const error = accounts.error ?? summary.error;
  if (error) {
    return (
      <>
        {header}
        <Alert>{getErrorMessage(error)}</Alert>
      </>
    );
  }

  if (accounts.data.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon="drive"
          title="ยังไม่ได้เชื่อมบัญชี Google Drive"
          description="เชื่อม Google Drive บัญชีแรกเพื่อเริ่มเห็นไฟล์ทั้งหมดของคุณในหน้าเดียว เชื่อมได้หลายบัญชี"
          action={<ConnectDriveButton />}
        />
      </>
    );
  }

  const { totals, byCategory, recentFiles } = summary.data;
  const categories = Object.entries(byCategory)
    .filter(([category]) => category !== 'folder')
    .sort(([, a], [, b]) => b.count - a.count);

  return (
    <>
      {header}

      <section className={styles.stats} aria-label="สรุปตัวเลข">
        <StatCard
          icon="file"
          label="ไฟล์ทั้งหมด"
          value={totals.files.toLocaleString('th-TH')}
          unit={`· ${totals.folders.toLocaleString('th-TH')} โฟลเดอร์`}
        />
        <StatCard
          icon="drive"
          label="บัญชีที่เชื่อมต่อ"
          value={totals.accounts}
          unit="บัญชี"
          hint={
            totals.accountsNeedingAttention > 0
              ? `${totals.accountsNeedingAttention} บัญชีต้องเชื่อมต่อใหม่`
              : undefined
          }
        />
        <StatCard icon="cloud" label="ขนาดไฟล์รวม" value={formatBytes(totals.storedBytes)} />
        <StatCard icon="sync" label="ซิงค์ล่าสุด" value={formatRelativeTime(totals.lastSyncedAt)} />
      </section>

      <section aria-labelledby="dashboard-accounts" className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 id="dashboard-accounts" className={styles.sectionTitle}>
            บัญชีที่เชื่อมต่อ
          </h2>
          <Link to="/drives">จัดการบัญชี</Link>
        </div>
        <ul className={styles.grid}>
          {accounts.data.map((account, index) => (
            <li key={account.id}>
              <DriveAccountCard account={account} colorIndex={index} />
            </li>
          ))}
        </ul>
      </section>

      {categories.length > 0 && (
        <section aria-labelledby="dashboard-types" className={styles.section}>
          <h2 id="dashboard-types" className={styles.sectionTitle}>
            ประเภทไฟล์
          </h2>
          <ul className={styles.categories}>
            {categories.map(([category, { count, bytes }]) => (
              <li key={category}>
                <Link to={`/files?type=${category}`} className={styles.category}>
                  <FileTypeIcon category={category} />
                  <span>
                    <span className={styles.categoryName}>
                      {CATEGORY_META[category]?.label ?? category}
                    </span>
                    <span className={styles.categoryMeta}>
                      {count.toLocaleString('th-TH')} ไฟล์ · {formatBytes(bytes)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="dashboard-recent" className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 id="dashboard-recent" className={styles.sectionTitle}>
            ไฟล์ที่แก้ไขล่าสุด
          </h2>
          <Link to="/recent">ดูทั้งหมด</Link>
        </div>
        {recentFiles.length > 0 ? (
          <FileTable items={recentFiles} caption="ไฟล์ที่แก้ไขล่าสุด" />
        ) : (
          <p className={styles.muted}>ยังไม่มีไฟล์ — กด Sync เพื่อดึงข้อมูลล่าสุด</p>
        )}
      </section>
    </>
  );
}
