import { formatBytes, formatDate, usagePercent } from '../../../shared/lib/format.js';
import { ProgressBar } from '../../../shared/ui/ProgressBar.jsx';
import styles from './DriveAccountCard.module.css';

const STATUS = {
  active: { label: 'เชื่อมต่อแล้ว', tone: 'ok' },
  reauth_required: { label: 'ต้องเชื่อมต่อใหม่', tone: 'warn' },
  error: { label: 'มีปัญหา', tone: 'danger' },
};

/** Storage nearly full is worth a visual warning before it actually fills up. */
const toneForUsage = (percent) => (percent >= 90 ? 'danger' : percent >= 75 ? 'warning' : 'accent');

/**
 * @param {object} props
 * @param {import('../api/drivesApi.js').DriveAccount} props.account
 * @param {number} props.colorIndex  Gives each account a stable color across the app.
 * @param {import('react').ReactNode} [props.actions]
 */
export function DriveAccountCard({ account, colorIndex, actions }) {
  const status = STATUS[account.status] ?? STATUS.error;

  return (
    <article className={styles.card} aria-label={`บัญชี ${account.email}`}>
      <header className={styles.header}>
        <span className={styles.avatar} data-color={colorIndex % 4} aria-hidden="true">
          {account.email.charAt(0).toUpperCase()}
        </span>
        <div className={styles.identity}>
          <p className={styles.email}>{account.email}</p>
          <p className={styles.meta}>เชื่อมเมื่อ {formatDate(account.connectedAt)}</p>
        </div>
        <span className={`${styles.status} ${styles[status.tone]}`}>{status.label}</span>
      </header>

      <div className={styles.quota}>
        <QuotaSummary email={account.email} quota={account.quota} />
      </div>

      {actions && <footer className={styles.actions}>{actions}</footer>}
    </article>
  );
}

/**
 * How storage is presented depends on what the numbers actually mean:
 *  - personal      → bar + "used of limit" (the user's own plan)
 *  - organization  → the user's own Drive usage only; a % of a whole university pool would mislead
 *  - unlimited     → usage only
 *  - unknown       → nothing reliable to show yet
 */
function QuotaSummary({ email, quota }) {
  if (quota.scope === 'organization') {
    return (
      <p className={styles.meta}>ใช้ไป {formatBytes(quota.usedBytes)} ใน Drive · พื้นที่ร่วมขององค์กร</p>
    );
  }
  if (quota.scope === 'unlimited') {
    return <p className={styles.meta}>ใช้ไป {formatBytes(quota.usedBytes)} · ไม่จำกัดพื้นที่</p>;
  }

  const percent = usagePercent(quota.usedBytes, quota.limitBytes);
  if (quota.scope !== 'personal' || percent === null) {
    return <p className={styles.meta}>ยังไม่มีข้อมูลพื้นที่ — จะอัปเดตเมื่อซิงค์</p>;
  }

  return (
    <>
      <ProgressBar value={percent} tone={toneForUsage(percent)} label={`พื้นที่ที่ใช้ของ ${email}`} />
      <p className={styles.quotaText}>
        <span>
          ใช้ไป {formatBytes(quota.usedBytes)} จาก {formatBytes(quota.limitBytes)}
        </span>
        <span>{percent}%</span>
      </p>
    </>
  );
}
