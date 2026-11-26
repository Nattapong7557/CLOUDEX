import { Icon } from '../../../shared/ui/Icon.jsx';
import styles from './StatCard.module.css';

/** One headline number on the dashboard. */
export function StatCard({ icon, label, value, unit, hint }) {
  return (
    <div className={styles.card}>
      <p className={styles.label}>
        <Icon name={icon} size={16} />
        {label}
      </p>
      <p className={styles.value}>
        {value}
        {unit && <span className={styles.unit}> {unit}</span>}
      </p>
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}
