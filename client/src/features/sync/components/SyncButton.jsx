import { Icon } from '../../../shared/ui/Icon.jsx';
import { useSyncAll, useSyncStatus } from '../hooks/useSync.js';
import styles from './SyncButton.module.css';

/** Navbar button: sync every linked account; spins while any sync is running. */
export function SyncButton() {
  const status = useSyncStatus();
  const syncAll = useSyncAll();

  const busy = syncAll.isPending || status.isBusy;
  const hasAccounts = (status.data?.accounts.length ?? 0) > 0;

  return (
    <>
      <button
        type="button"
        className={styles.button}
        onClick={() => syncAll.mutate()}
        disabled={busy || !hasAccounts}
        // Only explain WHY it is disabled; a title on the enabled button would override its
        // visible label for screen readers (the spoken name must match what sighted users see).
        title={hasAccounts ? undefined : 'ยังไม่ได้เชื่อมบัญชี Google Drive'}
      >
        <Icon name="sync" className={busy ? styles.spinning : undefined} />
        {busy ? 'กำลังซิงค์…' : 'Sync'}
      </button>
      {/* Screen readers hear when syncing starts and stops. */}
      <span className="visually-hidden" role="status">
        {busy ? 'กำลังซิงค์ข้อมูล' : ''}
      </span>
    </>
  );
}
