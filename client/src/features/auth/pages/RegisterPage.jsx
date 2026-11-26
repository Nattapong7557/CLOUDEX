import { Link } from 'react-router';

import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { RegisterForm } from '../components/RegisterForm.jsx';
import styles from './AuthPage.module.css';

/** After registering, the RedirectIfAuthenticated guard moves the new user into the app. */
export function RegisterPage() {
  useDocumentTitle('สมัครสมาชิก');

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>สร้างบัญชี CLOUDEX</h1>
        <p className={styles.subtitle}>สมัครแล้วเชื่อม Google Drive ได้หลายบัญชีทันที</p>
      </header>

      <RegisterForm />

      <p className={styles.switch}>
        มีบัญชีอยู่แล้ว? <Link to="/login">เข้าสู่ระบบ</Link>
      </p>
    </>
  );
}
