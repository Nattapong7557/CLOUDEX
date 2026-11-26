/** Thai wording for sync data — kept in one place so the page and its tests agree. */

export const TRIGGER_LABELS = {
  initial: 'ครั้งแรก',
  manual: 'กดซิงค์เอง',
  scheduled: 'อัตโนมัติ',
};

const ERROR_LABELS = {
  GOOGLE_REAUTH_REQUIRED: 'ต้องเชื่อมบัญชีใหม่',
  INTERRUPTED: 'ถูกขัดจังหวะ (เซิร์ฟเวอร์รีสตาร์ต)',
  SYNC_FAILED: 'เกิดข้อผิดพลาดระหว่างซิงค์',
};

/**
 * One line describing an account's sync health.
 * @param {import('./api/syncApi.js').AccountSyncStatus} account
 * @returns {{ tone: 'ok'|'warn'|'danger'|'busy', label: string }}
 */
export function describeAccountSync(account) {
  if (account.accountStatus === 'reauth_required') {
    return { tone: 'warn', label: 'ต้องเชื่อมบัญชีใหม่' };
  }
  if (account.isSyncing) return { tone: 'busy', label: 'กำลังซิงค์…' };
  if (!account.lastRun) return { tone: 'warn', label: 'ยังไม่เคยซิงค์' };
  if (account.lastRun.status === 'failed') {
    return { tone: 'danger', label: `ซิงค์ล่าสุดไม่สำเร็จ — ${describeRunError(account.lastRun.error)}` };
  }
  return { tone: 'ok', label: 'ข้อมูลเป็นปัจจุบัน' };
}

/** @param {string | null} error */
export function describeRunError(error) {
  return ERROR_LABELS[error] ?? ERROR_LABELS.SYNC_FAILED;
}
