import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { formatDateTime } from '../../../shared/lib/format.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { EmptyState } from '../../../shared/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { useFilterParams } from '../../files/hooks/useFilterParams.js';
import { ACTION_LABELS, describeMetadata } from '../adminLabels.js';
import { useAdminActivity } from '../hooks/useAdmin.js';
import styles from './AdminPages.module.css';

const FILTER_KEYS = ['userId', 'action', 'from', 'to'];

/** <input type="date"> gives "2026-11-26"; the API wants a full ISO timestamp (local midnight). */
const dayStart = (value) => (value ? new Date(`${value}T00:00:00`).toISOString() : undefined);
const dayAfter = (value) => {
  if (!value) return undefined;
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString();
};

/** Audit trail of the whole system, newest first. */
export function AdminActivityPage() {
  useDocumentTitle('Admin · Activity Log');
  const [filters, setFilters] = useFilterParams(FILTER_KEYS);
  const activity = useAdminActivity({
    userId: filters.userId,
    action: filters.action,
    from: dayStart(filters.from),
    to: dayAfter(filters.to),
  });
  const items = activity.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <PageHeader
        title="Activity Log"
        description="ประวัติการใช้งานทั้งระบบ — บันทึกเฉพาะรหัสอ้างอิง ไม่มีชื่อไฟล์ของผู้ใช้"
      />

      <div className={styles.filters} role="group" aria-label="ตัวกรองประวัติ">
        <label className={styles.field}>
          การกระทำ
          <select
            value={filters.action ?? ''}
            onChange={(event) => setFilters({ action: event.target.value || undefined })}
          >
            <option value="">ทั้งหมด</option>
            {Object.entries(ACTION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          ตั้งแต่วันที่
          <input
            type="date"
            value={filters.from ?? ''}
            onChange={(event) => setFilters({ from: event.target.value || undefined })}
          />
        </label>
        <label className={styles.field}>
          ถึงวันที่
          <input
            type="date"
            value={filters.to ?? ''}
            onChange={(event) => setFilters({ to: event.target.value || undefined })}
          />
        </label>
        {filters.userId && (
          <span className={styles.chip}>
            เฉพาะผู้ใช้ที่เลือก
            <button
              type="button"
              aria-label="ล้างตัวกรองผู้ใช้"
              onClick={() => setFilters({ userId: undefined })}
            >
              ✕
            </button>
          </span>
        )}
      </div>

      {activity.isPending && <FullPageSpinner />}
      {activity.isError && <Alert>{getErrorMessage(activity.error)}</Alert>}
      {activity.isSuccess && items.length === 0 && (
        <EmptyState icon="activity" title="ไม่มีรายการที่ตรงกับตัวกรอง" />
      )}
      {items.length > 0 && (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">ประวัติการใช้งาน</caption>
              <thead>
                <tr>
                  <th scope="col">เวลา</th>
                  <th scope="col">ผู้ใช้</th>
                  <th scope="col">การกระทำ</th>
                  <th scope="col">รายละเอียด</th>
                  <th scope="col">IP</th>
                </tr>
              </thead>
              <tbody>
                {items.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDateTime(entry.createdAt)}</td>
                    <td>
                      {entry.userEmail ?? <span className={styles.muted}>— (ไม่ระบุ / ถูกลบ)</span>}
                    </td>
                    <td>{ACTION_LABELS[entry.action] ?? entry.action}</td>
                    <td className={styles.muted}>{describeMetadata(entry.metadata) || '—'}</td>
                    <td className={styles.muted}>{entry.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.footer}>
            <span className={styles.muted}>แสดง {items.length} รายการ</span>
            {activity.hasNextPage && (
              <Button
                variant="secondary"
                loading={activity.isFetchingNextPage}
                onClick={() => activity.fetchNextPage()}
              >
                โหลดเพิ่ม
              </Button>
            )}
          </div>
        </>
      )}
    </>
  );
}
