import { Button } from './Button.jsx';
import styles from './ConfirmDialog.module.css';
import { Dialog, DialogActions } from './Dialog.jsx';

/**
 * "Are you sure?" dialog for actions that are hard to undo.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {import('react').ReactNode} props.children
 * @param {string} props.confirmLabel
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onCancel
 * @param {boolean} [props.busy]
 */
export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onCancel, busy }) {
  return (
    <Dialog open={open} title={title} onClose={onCancel} dismissible={!busy}>
      <div className={styles.body}>{children}</div>
      <DialogActions>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          ยกเลิก
        </Button>
        <Button onClick={onConfirm} loading={busy}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
