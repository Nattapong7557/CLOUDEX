import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { FileFilters } from '../components/FileFilters.jsx';
import { FileListView } from '../components/FileListView.jsx';
import { useFileList } from '../hooks/useFiles.js';
import { useFilterParams } from '../hooks/useFilterParams.js';

const FILTER_KEYS = ['accountId', 'type'];

/** Files (not folders) ordered by their last modification in Google Drive. */
export function RecentFilesPage() {
  useDocumentTitle('Recent Files');
  const [filters, setFilters] = useFilterParams(FILTER_KEYS);
  const query = useFileList({
    ...filters,
    sort: 'modified',
    includeFolders: false,
    trashed: false,
  });

  return (
    <>
      <PageHeader title="Recent Files" description="ไฟล์ที่ถูกแก้ไขล่าสุดจากทุกบัญชี" />
      <FileFilters
        value={filters}
        onChange={setFilters}
        show={{ search: false, type: true, sort: false }}
      />
      <FileListView
        query={query}
        caption="ไฟล์ที่แก้ไขล่าสุด"
        empty={{ icon: 'clock', title: 'ยังไม่มีไฟล์ที่แก้ไขล่าสุด' }}
      />
    </>
  );
}
