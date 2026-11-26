import styles from './AccountTag.module.css';

/** Small "which Drive is this from" label with the account's color. */
export function AccountTag({ email, colorIndex = 0 }) {
  const [localPart] = email.split('@');
  return (
    <span className={styles.tag} title={email}>
      <span className={styles.dot} data-color={colorIndex % 4} aria-hidden="true" />
      <span className="visually-hidden">บัญชี </span>
      {localPart}
    </span>
  );
}
