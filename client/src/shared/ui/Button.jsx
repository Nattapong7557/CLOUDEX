import { Spinner } from './Spinner.jsx';
import styles from './Button.module.css';

/**
 * @param {object} props
 * @param {'primary'|'secondary'|'ghost'} [props.variant='primary']
 * @param {boolean} [props.loading]  Disables the button and shows a spinner (prevents double submit).
 * @param {boolean} [props.fullWidth]
 * @param {import('react').ReactNode} [props.icon]
 */
export function Button({
  variant = 'primary',
  loading = false,
  fullWidth = false,
  icon,
  type = 'button',
  disabled,
  className = '',
  children,
  ...rest
}) {
  const classes = [styles.button, styles[variant], fullWidth && styles.fullWidth, className]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={16} /> : icon}
      <span>{children}</span>
    </button>
  );
}
