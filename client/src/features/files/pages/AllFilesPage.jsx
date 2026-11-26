import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { FileFilters } from '../components/FileFilters.jsx';
import { FileListView } from '../components/FileListView.jsx';
import { useFileList } from '../hooks/useFiles.js';
import { useFilterParams } from '../hooks/useFilterParams.js';

const FILTER_KEYS = ['q', 'accountId', 'type', 'sort'];

/** The unified view: every file from every linked Google Drive in one list. */
export function AllFilesPage() {
  useDocumentTitle('All Files');
  const [filters, setFilters] = useFilterParams(FILTER_KEYS);
  const query = useFileList({ ...filters, trashed: false });
  const isFiltered = Boolean(filters.q || filters.accountId || filters.type);

  return (
    <>
      <PageHeader title="All Files" description="ไฟล์จาก Google Drive ทุกบัญชีรวมไว้ในรายการเดียว" />
      <FileFilters value={filters} onChange={setFilters} />
      <FileListView
        query={query}
        caption="ไฟล์ทั้งหมดจากทุกบัญชี"
        empty={
          isFiltered
            ? {
                icon: 'search',
                title: 'ไม่พบไฟล์ที่ตรงกับเงื่อนไข',
                description: 'ลองเปลี่ยนคำค้นหาหรือตัวกรอง',
              }
            : {
                icon: 'file',
                title: 'ยังไม่มีไฟล์',
                description: 'เชื่อม Google Drive แล้วกด Sync เพื่อดึงรายการไฟล์',
              }
        }
      />
    </>
  );
}
