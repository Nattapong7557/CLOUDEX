import { Icon } from './Icon.jsx';
import styles from './Logo.module.css';

export function Logo() {
  return (
    <span className={styles.logo}>
      <span className={styles.mark}>
        <Icon name="cloud" size={18} />
      </span>
      <span className={styles.text}>
        <span className={styles.name}>CLOUDEX</span>
        <span className={styles.tagline}>Multi-Drive</span>
      </span>
    </span>
  );
}
