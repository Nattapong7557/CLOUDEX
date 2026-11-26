import { useId, useState } from 'react';

import { Icon } from '../../../shared/ui/Icon.jsx';
import styles from './DropZone.module.css';

/**
 * Drag-and-drop area that is also a normal file picker. The real <input type="file"> stays in the
 * page (visually hidden), so keyboard and screen-reader users can choose files the standard way.
 *
 * @param {{ onFiles: (files: File[]) => void, disabled?: boolean }} props
 */
export function DropZone({ onFiles, disabled = false }) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);

  const accept = (fileList) => {
    const files = [...(fileList ?? [])];
    if (files.length > 0 && !disabled) onFiles(files);
  };

  return (
    <label
      htmlFor={inputId}
      className={`${styles.zone} ${dragging ? styles.dragging : ''} ${disabled ? styles.disabled : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        accept(event.dataTransfer.files);
      }}
    >
      <Icon name="upload" size={28} />
      <span className={styles.title}>ลากไฟล์มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์</span>
      <span className={styles.hint}>เลือกได้หลายไฟล์พร้อมกัน</span>
      <input
        id={inputId}
        type="file"
        multiple
        disabled={disabled}
        className="visually-hidden"
        onChange={(event) => {
          accept(event.target.files);
          event.target.value = ''; // allow choosing the same file again
        }}
      />
    </label>
  );
}
