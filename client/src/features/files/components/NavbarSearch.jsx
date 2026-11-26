import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { Icon } from '../../../shared/ui/Icon.jsx';
import styles from './NavbarSearch.module.css';

/**
 * Global search in the navbar: searches every linked Drive by opening All Files with `?q=`.
 * A real <form role="search"> so Enter works and assistive tech announces it as a search landmark.
 */
export function NavbarSearch() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // While on All Files the box mirrors the active search; elsewhere it starts empty.
  const activeQuery = location.pathname === '/files' ? (searchParams.get('q') ?? '') : '';

  const [text, setText] = useState(activeQuery);
  const [syncedQuery, setSyncedQuery] = useState(activeQuery);
  if (activeQuery !== syncedQuery) {
    // Adjust state during render when the URL changes (React's recommended pattern).
    setSyncedQuery(activeQuery);
    setText(activeQuery);
  }

  const submit = (event) => {
    event.preventDefault();
    const q = text.trim();
    navigate(q ? `/files?q=${encodeURIComponent(q)}` : '/files');
  };

  return (
    <form role="search" className={styles.search} onSubmit={submit}>
      <Icon name="search" />
      <label htmlFor="navbar-search" className="visually-hidden">
        ค้นหาไฟล์จากทุกบัญชี
      </label>
      <input
        id="navbar-search"
        type="search"
        placeholder="ค้นหาไฟล์จากทุกบัญชี Google Drive…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={200}
      />
    </form>
  );
}
