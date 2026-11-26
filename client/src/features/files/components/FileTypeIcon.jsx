import { Icon } from '../../../shared/ui/Icon.jsx';
import { CATEGORY_META } from '../fileCategories.js';
import styles from './FileTypeIcon.module.css';

/** Colored badge per file type (XLS green, PPT orange…), as in the approved mockup. */
export function FileTypeIcon({ category }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.other;
  return (
    <span className={styles.icon} data-category={category} aria-hidden="true">
      {meta.badge ?? <Icon name="folder" size={16} />}
    </span>
  );
}
