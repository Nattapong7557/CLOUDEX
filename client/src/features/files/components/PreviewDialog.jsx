import { Button } from '../../../shared/ui/Button.jsx';
import { Dialog, DialogActions } from '../../../shared/ui/Dialog.jsx';
import { fileOperationsApi, startDownload } from '../api/fileOperationsApi.js';
import styles from './PreviewDialog.module.css';

/**
 * Inline preview of an image or PDF. The server only serves these two kinds inline, with a
 * locked-down Content-Security-Policy and `nosniff` — anything else is opened in Google instead.
 * (The PDF frame is not `sandbox`ed: browsers refuse to run their built-in PDF viewer inside a
 * sandboxed frame. Safety comes from the server's type allow-list and headers instead.)
 *
 * @param {{ file: import('../api/filesApi.js').DriveFileItem, onClose: () => void }} props
 */
export function PreviewDialog({ file, onClose }) {
  const src = fileOperationsApi.previewUrl(file.id);

  return (
    <Dialog open title={file.name} onClose={onClose} size="lg">
      <div className={styles.stage}>
        {file.mimeType === 'application/pdf' ? (
          <iframe src={src} title={`ตัวอย่าง ${file.name}`} className={styles.frame} />
        ) : (
          <img src={src} alt={`ตัวอย่าง ${file.name}`} className={styles.image} />
        )}
      </div>
      <DialogActions>
        <Button variant="secondary" onClick={() => startDownload(file.id)}>
          ดาวน์โหลด
        </Button>
        <Button onClick={onClose}>ปิด</Button>
      </DialogActions>
    </Dialog>
  );
}
