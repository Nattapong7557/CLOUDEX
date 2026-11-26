import { Link, useParams } from 'react-router';

import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { FileListView } from '../components/FileListView.jsx';
import { useFolder } from '../hooks/useFiles.js';
import styles from './FolderPage.module.css';

/** Link to the Upload page with this account and folder pre-selected. */
function uploadHere({ account, folder }) {
  const params = new URLSearchParams({ accountId: account.id });
  if (!folder.isRoot) {
    params.set('folderId', folder.googleFileId);
    params.set('folderName', folder.name);
  }
  return `/upload?${params}`;
}

/**
 * Folder browser for one account: /drives/:accountId (top level) or
 * /drives/:accountId/folders/:folderId (any sub-folder).
 */
export function FolderPage() {
  const { accountId, folderId } = useParams();
  const query = useFolder({ accountId, folderId });
  const firstPage = query.data?.pages[0];

  useDocumentTitle(firstPage?.folder.name ?? 'My Drives');

  return (
    <>
      <PageHeader
        title={firstPage?.folder.name ?? 'กำลังโหลด…'}
        description={firstPage?.account.email}
        actions={
          firstPage && (
            <Link to={uploadHere(firstPage)} className={styles.uploadLink}>
              อัปโหลดมาที่นี่
            </Link>
          )
        }
      />

      {firstPage && (
        <nav aria-label="ตำแหน่งโฟลเดอร์" className={styles.breadcrumb}>
          <ol>
            <li>
              <Link to="/drives">My Drives</Link>
            </li>
            {firstPage.breadcrumb.map((crumb, index) => {
              const isCurrent = index === firstPage.breadcrumb.length - 1;
              return (
                <li key={crumb.googleFileId}>
                  {isCurrent ? (
                    <span aria-current="page">{crumb.name}</span>
                  ) : (
                    <Link
                      to={
                        index === 0
                          ? `/drives/${accountId}`
                          : `/drives/${accountId}/folders/${crumb.googleFileId}`
                      }
                    >
                      {crumb.name}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <FileListView
        query={query}
        showAccount={false}
        caption={`ไฟล์ในโฟลเดอร์ ${firstPage?.folder.name ?? ''}`}
        empty={{ icon: 'drive', title: 'โฟลเดอร์นี้ว่างเปล่า' }}
      />
    </>
  );
}
