import { useId, useRef } from 'react';

import { ACTION_LABELS, availableActions } from '../filePermissions.js';
import styles from './FileActionsMenu.module.css';

const DANGEROUS = new Set(['trash', 'deleteForever']);

/**
 * "⋯" menu per file row, built on the native Popover API: it renders in the browser's top layer
 * (never clipped by the scrolling table), closes on Escape or an outside click, and needs no
 * extra library. Position is computed from the button when the menu opens.
 *
 * @param {{ file: import('../api/filesApi.js').DriveFileItem, onAction: (action: string, file: object) => void }} props
 */
export function FileActionsMenu({ file, onAction }) {
  const menuId = useId();
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const placeMenu = (event) => {
    if (event.newState !== 'open') return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menu = menuRef.current;
    menu.style.top = `${rect.bottom + 4}px`;
    menu.style.left = `${Math.max(8, rect.right - menu.offsetWidth)}px`;
  };

  const choose = (action) => {
    menuRef.current.hidePopover?.();
    onAction(action, file);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        popoverTarget={menuId}
        aria-label={`การจัดการ ${file.name}`}
      >
        ⋯
      </button>
      <div ref={menuRef} id={menuId} popover="auto" className={styles.menu} onToggle={placeMenu}>
        <ul aria-label={`การจัดการ ${file.name}`}>
          {availableActions(file).map((action) => (
            <li key={action}>
              <button
                type="button"
                className={DANGEROUS.has(action) ? styles.danger : undefined}
                onClick={() => choose(action)}
              >
                {ACTION_LABELS[action]}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
