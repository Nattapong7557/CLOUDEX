import { Link } from 'react-router';

import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { LoginForm } from '../components/LoginForm.jsx';
import styles from './AuthPage.module.css';

/**
 * After a successful login the user lands in the query cache, and the RedirectIfAuthenticated
 * guard around this page sends them on to where they originally wanted to go.
 */
export function LoginPage() {
  useDocumentTitle('เข้าสู่ระบบ');

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>เข้าสู่ระบบ</h1>
        <p className={styles.subtitle}>จัดการไฟล์จาก Google Drive ทุกบัญชีในที่เดียว</p>
      </header>

      <LoginForm />

      <p className={styles.switch}>
        ยังไม่มีบัญชี? <Link to="/register">สมัครสมาชิก</Link>
      </p>
    </>
  );
}
