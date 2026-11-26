/**
 * After Google redirects back, the server sends the browser to `/drives?connect=…&reason=…`.
 * This maps that outcome to a message for the user.
 */
const FAILURE_MESSAGES = {
  ACCESS_DENIED: 'คุณกดยกเลิกที่หน้าของ Google จึงยังไม่ได้เชื่อมบัญชี',
  DRIVE_PERMISSION_DENIED:
    'CLOUDEX ต้องได้รับสิทธิ์เข้าถึง Google Drive — กรุณาลองใหม่และติ๊กอนุญาตสิทธิ์ Drive ด้วย',
  STATE_MISMATCH: 'การเชื่อมต่อถูกยกเลิกเพื่อความปลอดภัย (เริ่มจากเบราว์เซอร์อื่น หรือใช้เวลานานเกินไป) กรุณาลองใหม่',
  STATE_INVALID: 'ลิงก์เชื่อมต่อนี้ถูกใช้ไปแล้ว กรุณากดเชื่อมบัญชีใหม่อีกครั้ง',
  STATE_EXPIRED: 'หมดเวลาการเชื่อมต่อ (10 นาที) กรุณากดเชื่อมบัญชีใหม่อีกครั้ง',
};

const GENERIC_FAILURE = 'เชื่อมต่อ Google Drive ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';

/**
 * @param {URLSearchParams} params
 * @returns {{ tone: 'success'|'danger', message: string } | null}
 */
export function readConnectResult(params) {
  const outcome = params.get('connect');
  if (outcome === 'success') return { tone: 'success', message: 'เชื่อมบัญชี Google Drive สำเร็จ' };
  if (outcome === 'error') {
    return { tone: 'danger', message: FAILURE_MESSAGES[params.get('reason')] ?? GENERIC_FAILURE };
  }
  return null;
}
