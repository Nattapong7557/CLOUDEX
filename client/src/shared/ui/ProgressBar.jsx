import styles from './ProgressBar.module.css';

/**
 * Accessible progress/usage bar. Screen readers announce `label` and the value.
 * @param {{ value: number, label: string, tone?: 'accent'|'warning'|'danger' }} props  value 0–100
 */
export function ProgressBar({ value, label, tone = 'accent' }) {
  return (
    <div
      className={styles.track}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <span className={`${styles.fill} ${styles[tone]}`} style={{ width: `${value}%` }} />
    </div>
  );
}
