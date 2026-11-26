import { Outlet } from 'react-router';

import { Icon } from '../../shared/ui/Icon.jsx';
import { Logo } from '../../shared/ui/Logo.jsx';
import styles from './AuthLayout.module.css';

const HIGHLIGHTS = [
  'เห็นไฟล์จาก Google Drive ทุกบัญชีในหน้าเดียว',
  'อัปโหลด ดาวน์โหลด เปลี่ยนชื่อ ลบ ได้จากที่เดียว',
  'ข้อมูลเข้าสู่ระบบของ Google ถูกเข้ารหัสทุกบัญชี',
];

/** Two-column shell for login / register. */
export function AuthLayout() {
  return (
    <div className={styles.layout}>
      <aside className={styles.brandPanel}>
        <Logo />
        <div>
          <h2 className={styles.headline}>รวมทุก Google Drive ไว้ในที่เดียว</h2>
          <ul className={styles.highlights}>
            {HIGHLIGHTS.map((text) => (
              <li key={text}>
                <Icon name="check" size={16} />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className={styles.footnote}>Multi-Account Cloud File Management System</p>
      </aside>

      <main className={styles.formPanel}>
        <div className={styles.formCard}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
