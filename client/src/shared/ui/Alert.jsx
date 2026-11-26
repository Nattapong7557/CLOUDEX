import { Icon } from './Icon.jsx';
import styles from './Alert.module.css';

/**
 * @param {{ tone?: 'danger'|'success'|'warning', children: import('react').ReactNode }} props
 * Errors use role="alert" so screen readers announce them immediately.
 */
export function Alert({ tone = 'danger', children }) {
  return (
    <div
      className={`${styles.alert} ${styles[tone]}`}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <Icon name={tone === 'success' ? 'check' : 'alert'} />
      <div>{children}</div>
    </div>
  );
}
