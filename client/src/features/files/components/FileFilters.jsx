import { useEffect, useEffectEvent, useState } from 'react';

import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { Icon } from '../../../shared/ui/Icon.jsx';
import { useDriveAccounts } from '../../drives/hooks/useDrives.js';
import { TYPE_FILTER_OPTIONS } from '../fileCategories.js';
import styles from './FileFilters.module.css';

/**
 * Search box + account + type + sort filters. Controlled from outside (the page keeps the values
 * in the URL), so filters survive reloads, work with the Back button and can be shared as a link.
 *
 * @param {object} props
 * @param {{ q?: string, accountId?: string, type?: string, sort?: string }} props.value
 * @param {(patch: Record<string, string | undefined>) => void} props.onChange
 * @param {{ search?: boolean, type?: boolean, sort?: boolean }} [props.show]
 */
export function FileFilters({ value, onChange, show = { search: true, type: true, sort: true } }) {
  const accounts = useDriveAccounts();
  const [searchText, setSearchText] = useState(value.q ?? '');
  const [syncedQ, setSyncedQ] = useState(value.q);
  const debouncedSearch = useDebouncedValue(searchText.trim(), 300);

  // Outside changes (e.g. a search from the navbar) flow into the box. Adjusting state DURING
  // render when a prop changes is React's recommended alternative to a "sync" effect: no extra
  // render pass, no flicker. (https://react.dev/learn/you-might-not-need-an-effect)
  if (value.q !== syncedQ) {
    setSyncedQ(value.q);
    setSearchText(value.q ?? '');
  }

  // Typing flows out once the user pauses. useEffectEvent reads the latest `value`/`onChange`
  // without making them dependencies, so ONLY a new debounced text triggers an update.
  const publishSearch = useEffectEvent((text) => {
    if (text !== (value.q ?? '')) onChange({ q: text || undefined });
  });
  useEffect(() => publishSearch(debouncedSearch), [debouncedSearch]);

  return (
    <div className={styles.filters} role="group" aria-label="ตัวกรองไฟล์">
      {show.search && (
        <label className={styles.search}>
          <Icon name="search" />
          <span className="visually-hidden">ค้นหาชื่อไฟล์</span>
          <input
            type="search"
            placeholder="ค้นหาชื่อไฟล์…"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            maxLength={200}
          />
        </label>
      )}

      <label className={styles.select}>
        <span className="visually-hidden">บัญชี</span>
        <select
          value={value.accountId ?? ''}
          onChange={(event) => onChange({ accountId: event.target.value || undefined })}
        >
          <option value="">ทุกบัญชี</option>
          {accounts.data?.map((account) => (
            <option key={account.id} value={account.id}>
              {account.email}
            </option>
          ))}
        </select>
      </label>

      {show.type && (
        <label className={styles.select}>
          <span className="visually-hidden">ประเภทไฟล์</span>
          <select
            value={value.type ?? ''}
            onChange={(event) => onChange({ type: event.target.value || undefined })}
          >
            <option value="">ทุกประเภท</option>
            {TYPE_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {show.sort && (
        <label className={styles.select}>
          <span className="visually-hidden">เรียงตาม</span>
          <select
            value={value.sort ?? 'modified'}
            onChange={(event) =>
              onChange({ sort: event.target.value === 'modified' ? undefined : event.target.value })
            }
          >
            <option value="modified">แก้ไขล่าสุดก่อน</option>
            <option value="name">ชื่อ ก–ฮ / A–Z</option>
          </select>
        </label>
      )}
    </div>
  );
}
