import { Link } from 'react-router';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { formatDateTime, formatRelativeTime } from '../../../shared/lib/format.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { EmptyState } from '../../../shared/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { SyncButton } from '../components/SyncButton.jsx';
import { useSyncAccount, useSyncStatus } from '../hooks/useSync.js';
import { describeAccountSync, describeRunError, TRIGGER_LABELS } from '../syncLabels.js';
import styles from './SyncStatusPage.module.css';

export function SyncStatusPage() {
  useDocumentTitle('Sync Status');
  const status = useSyncStatus();
  const syncAccount = useSyncAccount();

  const emailById = new Map(status.data?.accounts.map((a) => [a.accountId, a.email]));

  return (
    <>
      <PageHeader
        title="Sync Status"
        description="สถานะการดึงข้อมูลจาก Google Drive ของแต่ละบัญชี — ระบบซิงค์ให้อัตโนมัติทุก 15 นาที"
        actions={<SyncButton />}
      />

      {status.isPending && <FullPageSpinner />}
      {status.isError && <Alert>{getErrorMessage(status.error)}</Alert>}
      {syncAccount.isError && <Alert>{getErrorMessage(syncAccount.error)}</Alert>}

      {status.isSuccess && status.data.accounts.length === 0 && (
        <EmptyState
          icon="activity"
          title="ยังไม่มีบัญชีให้ซิงค์"
          description="เชื่อม Google Drive ก่อน แล้วระบบจะเริ่มซิงค์ให้ทันที"
          action={<Link to="/drives">ไปที่ My Drives</Link>}
        />
      )}

      {status.isSuccess && status.data.accounts.length > 0 && (
        <>
          <ul className={styles.accounts}>
            {status.data.accounts.map((account) => {
              const health = describeAccountSync(account);
              return (
                <li key={account.accountId} className={styles.account}>
                  <div className={styles.accountMain}>
                    <p className={styles.email}>{account.email}</p>
                    <p className={`${styles.health} ${styles[health.tone]}`}>{health.label}</p>
                  </div>
                  <dl className={styles.facts}>
                    <div>
                      <dt>ซิงค์ล่าสุด</dt>
                      <dd title={formatDateTime(account.lastSyncedAt)}>
                        {formatRelativeTime(account.lastSyncedAt)}
                      </dd>
                    </div>
                    <div>
                      <dt>จำนวนไฟล์</dt>
                      <dd>{account.fileCount.toLocaleString('th-TH')}</dd>
                    </div>
                  </dl>
                  {account.accountStatus === 'reauth_required' ? (
                    <Link to="/drives" className={styles.action}>
                      ไปเชื่อมต่อใหม่
                    </Link>
                  ) : (
                    <Button
                      variant="secondary"
                      className={styles.action}
                      disabled={account.isSyncing}
                      loading={syncAccount.isPending && syncAccount.variables === account.accountId}
                      onClick={() => syncAccount.mutate(account.accountId)}
                    >
                      ซิงค์บัญชีนี้
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>

          <section aria-labelledby="sync-history" className={styles.history}>
            <h2 id="sync-history" className={styles.sectionTitle}>
              ประวัติการซิงค์
            </h2>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">เวลา</th>
                    <th scope="col">บัญชี</th>
                    <th scope="col">ประเภท</th>
                    <th scope="col">ผลลัพธ์</th>
                    <th scope="col" className={styles.number}>
                      รายการที่เปลี่ยน
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {status.data.recentRuns.map((run) => (
                    <tr key={run.id}>
                      <td>{formatDateTime(run.startedAt)}</td>
                      <td>{emailById.get(run.accountId)}</td>
                      <td>{TRIGGER_LABELS[run.trigger]}</td>
                      <td>
                        <RunResult run={run} />
                      </td>
                      <td className={styles.number}>
                        {run.status === 'succeeded'
                          ? run.itemsChanged.toLocaleString('th-TH')
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

function RunResult({ run }) {
  if (run.status === 'running') return <span className={styles.busy}>กำลังซิงค์…</span>;
  if (run.status === 'succeeded') return <span className={styles.ok}>สำเร็จ</span>;
  return <span className={styles.danger}>ไม่สำเร็จ — {describeRunError(run.error)}</span>;
}
