import { Icon } from './Icon.jsx';
import styles from './EmptyState.module.css';

/**
 * @param {{ icon: string, title: string, description?: string, action?: import('react').ReactNode }} props
 */
export function EmptyState({ icon, title, description, action }) {
  return (
    <section className={styles.empty}>
      <span className={styles.icon}>
        <Icon name={icon} size={28} />
      </span>
      <h2 className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}
