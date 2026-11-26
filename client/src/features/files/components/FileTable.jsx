import { Link } from 'react-router';

import { formatBytes, formatDateTime, formatRelativeTime } from '../../../shared/lib/format.js';
import { useAccountColors } from '../../drives/hooks/useAccountColors.js';
import { AccountTag } from './AccountTag.jsx';
import { FileActionsMenu } from './FileActionsMenu.jsx';
import styles from './FileTable.module.css';
import { FileTypeIcon } from './FileTypeIcon.jsx';

/**
 * Table of files from one or many accounts.
 *  - Folders open inside CLOUDEX (folder browser).
 *  - Files open in Google (Docs/Sheets/Slides editor or Drive preview) in a new tab — the approved
 *    way to edit Office files (design decision D3). `noopener noreferrer` stops the opened page
 *    from controlling or learning about this tab.
 *
 * @param {object} props
 * @param {import('../api/filesApi.js').DriveFileItem[]} props.items
 * @param {boolean} [props.showAccount=true]
 * @param {string} [props.caption]  Read by screen readers to describe the table.
 * @param {(action: string, file: object) => void} [props.onAction]  Adds a "⋯" actions column.
 */
export function FileTable({ items, showAccount = true, caption = 'รายการไฟล์', onAction }) {
  const colors = useAccountColors();

  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">ชื่อไฟล์</th>
            {showAccount && <th scope="col">บัญชี</th>}
            <th scope="col">แก้ไขล่าสุด</th>
            <th scope="col" className={styles.number}>
              ขนาด
            </th>
            {onAction && (
              <th scope="col">
                <span className="visually-hidden">การจัดการ</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((file) => (
            <tr key={file.id}>
              <td>
                <div className={styles.name}>
                  <FileTypeIcon category={file.category} />
                  <FileName file={file} />
                </div>
              </td>
              {showAccount && (
                <td>
                  <AccountTag email={file.account.email} colorIndex={colors.get(file.account.id)} />
                </td>
              )}
              <td title={formatDateTime(file.modifiedTime)}>
                {formatRelativeTime(file.modifiedTime)}
              </td>
              <td className={styles.number}>{file.isFolder ? '—' : formatBytes(file.sizeBytes)}</td>
              {onAction && (
                <td className={styles.actions}>
                  <FileActionsMenu file={file} onAction={onAction} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FileName({ file }) {
  if (file.isFolder && !file.trashed) {
    return (
      <Link to={`/drives/${file.account.id}/folders/${file.googleFileId}`} className={styles.link}>
        {file.name}
      </Link>
    );
  }
  if (file.webViewLink) {
    return (
      <a href={file.webViewLink} target="_blank" rel="noopener noreferrer" className={styles.link}>
        {file.name}
        <span className="visually-hidden"> (เปิดใน Google แท็บใหม่)</span>
      </a>
    );
  }
  return <span>{file.name}</span>;
}
