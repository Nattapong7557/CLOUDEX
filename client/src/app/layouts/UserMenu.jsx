import { useNavigate } from 'react-router';

import { useCurrentUser, useLogout } from '../../features/auth/hooks/useAuth.js';
import { Icon } from '../../shared/ui/Icon.jsx';
import styles from './UserMenu.module.css';

const ROLE_LABELS = { customer: 'Customer', admin: 'Admin' };

export function UserMenu() {
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  const navigate = useNavigate();

  if (!user) return null;

  const handleLogout = () =>
    logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });

  return (
    <div className={styles.menu}>
      <span className={styles.avatar} aria-hidden="true">
        {user.displayName.charAt(0).toUpperCase()}
      </span>
      <span className={styles.identity}>
        <span className={styles.name}>{user.displayName}</span>
        <span className={styles.role}>{ROLE_LABELS[user.role]}</span>
      </span>
      <button
        type="button"
        className={styles.logout}
        onClick={handleLogout}
        disabled={logout.isPending}
        aria-label="ออกจากระบบ"
        title="ออกจากระบบ"
      >
        <Icon name="logout" />
      </button>
    </div>
  );
}
