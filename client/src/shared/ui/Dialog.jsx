import { useEffect, useId, useRef } from 'react';

import styles from './Dialog.module.css';

/**
 * Modal dialog built on the native <dialog> element. `showModal()` gives focus trapping,
 * Escape-to-close and an inert background for free — the accessible behaviour browsers already
 * implement correctly, instead of re-implementing it by hand.
 *
 * React state stays the single source of truth: Escape asks the parent to close (`onClose`);
 * the parent decides by changing `open`.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {() => void} props.onClose
 * @param {boolean} [props.dismissible=true]  false while work is in progress
 * @param {'sm'|'lg'} [props.size='sm']
 * @param {import('react').ReactNode} props.children
 */
export function Dialog({ open, title, onClose, dismissible = true, size = 'sm', children }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className={`${styles.dialog} ${styles[size]}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
    >
      {open && (
        <>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {children}
        </>
      )}
    </dialog>
  );
}

/** Right-aligned button row at the bottom of a dialog. */
export function DialogActions({ children }) {
  return <div className={styles.actions}>{children}</div>;
}
