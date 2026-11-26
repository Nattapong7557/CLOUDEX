import { useId, useState } from 'react';

import { Icon } from './Icon.jsx';
import styles from './TextField.module.css';

/**
 * Labelled input with an accessible error message.
 * In React 19 `ref` is a normal prop, so react-hook-form can attach its ref straight to <input>.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {string} [props.error]  When set, the field is marked invalid and the message is announced.
 * @param {string} [props.hint]
 * @param {boolean} [props.revealable]  Adds a show/hide toggle (for passwords).
 * @param {import('react').Ref<HTMLInputElement>} [props.ref]
 */
export function TextField({
  label,
  error,
  hint,
  revealable = false,
  type = 'text',
  id,
  ref,
  ...inputProps
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const [revealed, setRevealed] = useState(false);
  const message = error ?? hint;

  return (
    <div className={styles.field}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      <div className={styles.control}>
        <input
          ref={ref}
          id={inputId}
          type={revealable && revealed ? 'text' : type}
          className={`${styles.input} ${error ? styles.invalid : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          {...inputProps}
        />
        {revealable && (
          <button
            type="button"
            className={styles.reveal}
            onClick={() => setRevealed((value) => !value)}
            aria-label={revealed ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
            aria-pressed={revealed}
          >
            <Icon name={revealed ? 'eyeOff' : 'eye'} />
          </button>
        )}
      </div>
      {message && (
        <p
          id={messageId}
          className={error ? styles.error : styles.hint}
          role={error ? 'alert' : undefined}
        >
          {message}
        </p>
      )}
    </div>
  );
}
