import { Link, Outlet } from 'react-router';

import { useCurrentUser } from '../../features/auth/hooks/useAuth.js';
import { NavbarSearch } from '../../features/files/components/NavbarSearch.jsx';
import { NotificationBell } from '../../features/notifications/components/NotificationBell.jsx';
import { SyncButton } from '../../features/sync/components/SyncButton.jsx';
import { countSyncProblems, useSyncStatus } from '../../features/sync/hooks/useSync.js';
import { Logo } from '../../shared/ui/Logo.jsx';
import { navigationFor } from '../navigation.js';
import styles from './AppLayout.module.css';
import { Sidebar } from './Sidebar.jsx';
import { UserMenu } from './UserMenu.jsx';

/** Shell for every logged-in page: navbar on top, sidebar on the left, page in the middle. */
export function AppLayout() {
  const { data: user } = useCurrentUser();
  const syncStatus = useSyncStatus();
  const badges = {
    '/sync': { count: countSyncProblems(syncStatus.data), label: 'บัญชีที่ต้องตรวจสอบ' },
  };

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>
        ข้ามไปยังเนื้อหาหลัก
      </a>

      <header className={styles.navbar}>
        <Link to="/" className={styles.brand} aria-label="CLOUDEX หน้าแรก">
          <Logo />
        </Link>
        <NavbarSearch />
        <div className={styles.actions}>
          <SyncButton />
          <NotificationBell />
          <UserMenu />
        </div>
      </header>

      <Sidebar sections={navigationFor(user.role)} badges={badges} />

      <main id="main-content" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
