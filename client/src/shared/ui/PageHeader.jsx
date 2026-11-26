import styles from './PageHeader.module.css';

/** @param {{ title: string, description?: string, actions?: import('react').ReactNode }} props */
export function PageHeader({ title, description, actions }) {
  return (
    <header className={styles.header}>
      <div>
        <h1 className={styles.title}>{title}</h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
