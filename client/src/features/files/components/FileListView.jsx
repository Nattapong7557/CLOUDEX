import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { EmptyState } from '../../../shared/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { allItems } from '../hooks/useFiles.js';
import styles from './FileListView.module.css';
import { FileTable } from './FileTable.jsx';
import { useFileActions } from './useFileActions.jsx';

/**
 * Renders any paginated file query: loading, error, empty and "load more" states included, so
 * every page (All Files, Recent, Trash, folders) behaves identically.
 *
 * @param {object} props
 * @param {import('@tanstack/react-query').UseInfiniteQueryResult} props.query
 * @param {{ icon: string, title: string, description?: string }} props.empty
 * @param {boolean} [props.showAccount]
 * @param {string} [props.caption]
 */
export function FileListView({ query, empty, showAccount, caption }) {
  // Hooks must run on every render, so this sits above the early returns below.
  const actions = useFileActions();

  if (query.isPending) return <FullPageSpinner label="กำลังโหลดไฟล์…" />;
  if (query.isError) return <Alert>{getErrorMessage(query.error)}</Alert>;

  const items = allItems(query.data);
  if (items.length === 0) return <EmptyState {...empty} />;

  return (
    <div className={styles.view} aria-busy={query.isFetching || undefined}>
      {actions.elements}
      <FileTable
        items={items}
        showAccount={showAccount}
        caption={caption}
        onAction={actions.onAction}
      />
      <div className={styles.footer}>
        <span className={styles.count}>แสดง {items.length.toLocaleString('th-TH')} รายการ</span>
        {query.hasNextPage && (
          <Button
            variant="secondary"
            loading={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            โหลดเพิ่ม
          </Button>
        )}
      </div>
      {query.isFetchNextPageError && <Alert>{getErrorMessage(query.error)}</Alert>}
    </div>
  );
}
