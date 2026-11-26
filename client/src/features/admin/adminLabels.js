/** Thai wording for admin data, in one place. */

export const ACTION_LABELS = {
  'auth.register': 'สมัครสมาชิก',
  'auth.login': 'เข้าสู่ระบบ',
  'auth.login_failed': 'เข้าสู่ระบบไม่สำเร็จ',
  'auth.logout': 'ออกจากระบบ',
  'auth.password_changed': 'เปลี่ยนรหัสผ่าน',
  'user.profile_updated': 'แก้ไขโปรไฟล์',
  'user.settings_updated': 'แก้ไขการตั้งค่า',
  'drive.connected': 'เชื่อม Google Drive',
  'drive.disconnected': 'ยกเลิกการเชื่อม Google Drive',
  'file.uploaded': 'อัปโหลดไฟล์',
  'file.downloaded': 'ดาวน์โหลดไฟล์',
  'file.updated': 'เปลี่ยนชื่อ/ย้ายไฟล์',
  'file.trashed': 'ย้ายไฟล์ไปถังขยะ',
  'file.restored': 'กู้คืนไฟล์',
  'file.deleted': 'ลบไฟล์ถาวร',
  'admin.user_updated': 'ผู้ดูแลแก้ไขผู้ใช้',
  'admin.user_deleted': 'ผู้ดูแลลบผู้ใช้',
};

export const ROLE_LABELS = { customer: 'Customer', admin: 'Admin' };
export const STATUS_LABELS = { active: 'ใช้งานได้', suspended: 'ถูกระงับ' };
export const DRIVE_STATUS_LABELS = {
  active: 'เชื่อมต่อแล้ว',
  reauth_required: 'ต้องเชื่อมต่อใหม่',
  error: 'มีปัญหา',
};
export const STORAGE_SCOPE_LABELS = {
  personal: 'ส่วนตัว',
  organization: 'พื้นที่ร่วมองค์กร',
  unlimited: 'ไม่จำกัด',
};

/** Short human summary of an audit entry's metadata (it only ever holds ids and coarse facts). */
export function describeMetadata(metadata = {}) {
  const parts = [];
  if (metadata.reason) parts.push(`เหตุผล: ${metadata.reason}`);
  if (metadata.status) parts.push(`สถานะ → ${STATUS_LABELS[metadata.status] ?? metadata.status}`);
  if (metadata.role) parts.push(`สิทธิ์ → ${ROLE_LABELS[metadata.role] ?? metadata.role}`);
  if (metadata.category) parts.push(`ประเภท: ${metadata.category}`);
  if (metadata.renamed) parts.push('เปลี่ยนชื่อ');
  if (metadata.moved) parts.push('ย้าย');
  if (metadata.changed) parts.push(`แก้: ${metadata.changed}`);
  return parts.join(' · ');
}
