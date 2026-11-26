/**
 * Maps stable backend error codes to Thai messages for users. The backend speaks in codes
 * (machine-readable); the frontend decides how to phrase them for people.
 */
const MESSAGES = {
  INVALID_CREDENTIALS: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
  EMAIL_TAKEN: 'อีเมลนี้ถูกใช้สมัครแล้ว',
  ACCOUNT_SUSPENDED: 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ',
  TOO_MANY_REQUESTS: 'ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
  SESSION_EXPIRED: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง',
  REFRESH_TOKEN_REUSED: 'เพื่อความปลอดภัย ระบบได้ออกจากระบบให้ กรุณาเข้าสู่ระบบอีกครั้ง',
  FORBIDDEN: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  SERVICE_UNAVAILABLE: 'เซิร์ฟเวอร์ไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่อีกครั้งในไม่กี่วินาที',
  NETWORK_ERROR: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต',
  TIMEOUT: 'เซิร์ฟเวอร์ตอบกลับช้าเกินไป กรุณาลองใหม่',
  // Files & Drive
  PAYLOAD_TOO_LARGE: 'ไฟล์มีขนาดใหญ่เกินกว่าที่ระบบอนุญาต',
  DRIVE_STORAGE_FULL: 'พื้นที่ Google Drive ของบัญชีนี้เต็มแล้ว',
  DRIVE_PERMISSION_DENIED: 'Google Drive ไม่อนุญาตให้ทำรายการนี้กับบัญชีนี้',
  GOOGLE_REAUTH_REQUIRED: 'บัญชี Google นี้ต้องเชื่อมต่อใหม่ก่อน (ไปที่ My Drives)',
  NOT_SYNCED_YET: 'บัญชีนี้ยังซิงค์ครั้งแรกไม่เสร็จ กรุณารอสักครู่',
  FILE_GONE: 'ไฟล์นี้ถูกลบออกจาก Google Drive ไปแล้ว',
  FILE_IN_TRASH: 'ไฟล์อยู่ในถังขยะ กรุณากู้คืนก่อน',
  FILE_NOT_IN_TRASH: 'ต้องย้ายไฟล์ไปถังขยะก่อนจึงจะลบถาวรได้',
  FOLDER_NOT_FOUND: 'ไม่พบโฟลเดอร์ปลายทาง',
  INVALID_MOVE_TARGET: 'ย้ายโฟลเดอร์ไปไว้ในตัวเองหรือโฟลเดอร์ย่อยของมันไม่ได้',
  NOT_DOWNLOADABLE: 'ไฟล์ประเภทนี้ดาวน์โหลดไม่ได้ กรุณาเปิดใน Google แทน',
  FOLDER_NOT_DOWNLOADABLE: 'ดาวน์โหลดทั้งโฟลเดอร์ไม่ได้',
  PREVIEW_NOT_SUPPORTED: 'ดูตัวอย่างไฟล์ประเภทนี้ไม่ได้ กรุณาเปิดใน Google แทน',
  NOT_FOUND: 'ไม่พบรายการนี้',
  // Admin
  LAST_ADMIN: 'ระบบต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อย 1 คน',
  CANNOT_MODIFY_SELF: 'ผู้ดูแลระบบแก้ไขหรือลบบัญชีของตัวเองจากหน้านี้ไม่ได้',
};

const FALLBACK = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง';

/** @param {import('./ApiError.js').ApiError | unknown} error */
export function getErrorMessage(error) {
  return MESSAGES[error?.code] ?? FALLBACK;
}
