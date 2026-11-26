import { Link } from 'react-router';

import { useDocumentTitle } from '../../shared/hooks/useDocumentTitle.js';
import { EmptyState } from '../../shared/ui/EmptyState.jsx';

export function NotFoundPage() {
  useDocumentTitle('ไม่พบหน้านี้');
  return (
    <EmptyState
      icon="alert"
      title="ไม่พบหน้าที่คุณต้องการ"
      description="หน้านี้อาจถูกย้าย หรือยังไม่เปิดให้ใช้งาน"
      action={<Link to="/">กลับไปหน้า Dashboard</Link>}
    />
  );
}
