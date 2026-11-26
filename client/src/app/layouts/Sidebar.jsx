import { NavLink } from 'react-router';

import { Icon } from '../../shared/ui/Icon.jsx';
import styles from './Sidebar.module.css';

/**
 * @param {object} props
 * @param {import('../navigation.js').NavSection[]} props.sections
 * @param {Record<string, { count: number, label: string }>} [props.badges]
 *   Keyed by item path, e.g. `{ '/sync': { count: 1, label: 'บัญชีที่มีปัญหา' } }`.
 */
export function Sidebar({ sections, badges = {} }) {
  return (
    <nav className={styles.sidebar} aria-label="เมนูหลัก">
      {sections.map((section) => (
        <div key={section.id} className={styles.section}>
          {section.label && <p className={styles.sectionLabel}>{section.label}</p>}
          <ul className={styles.list}>
            {section.items.map((item) => {
              const badge = badges[item.to];
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
                  >
                    <Icon name={item.icon} />
                    {item.label}
                    {badge?.count > 0 && (
                      <span className={styles.badge} aria-label={`${badge.count} ${badge.label}`}>
                        {badge.count}
                      </span>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
