import styles from './Spinner.module.css';

/** @param {{ size?: number, label?: string }} props  `label` makes it announce to screen readers. */
export function Spinner({ size = 20, label }) {
  return (
    <span
      className={styles.spinner}
      style={{ width: size, height: size }}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
