import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { FileFilters } from '../components/FileFilters.jsx';
import { FileListView } from '../components/FileListView.jsx';
import { useFileList } from '../hooks/useFiles.js';
import { useFilterParams } from '../hooks/useFilterParams.js';

const FILTER_KEYS = ['accountId'];

/** Files in each account's Google Drive trash — filter by account to see one trash at a time. */
export function TrashPage() {
  useDocumentTitle('Trash');
  const [filters, setFilters] = useFilterParams(FILTER_KEYS);
  const query = useFileList({ ...filters, trashed: true });

  return (
    <>
      <PageHeader
        title="Trash"
        description="ไฟล์ในถังขยะของแต่ละบัญชี — Google จะลบถาวรอัตโนมัติเมื่อครบ 30 วัน"
      />
      <FileFilters
        value={filters}
        onChange={setFilters}
        show={{ search: false, type: false, sort: false }}
      />
      <FileListView
        query={query}
        caption="ไฟล์ในถังขยะ"
        empty={{ icon: 'trash', title: 'ถังขยะว่างเปล่า' }}
      />
    </>
  );
}
