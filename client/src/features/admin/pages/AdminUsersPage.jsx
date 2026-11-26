import { useEffect, useEffectEvent, useState } from 'react';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { formatRelativeTime } from '../../../shared/lib/format.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { useCurrentUser } from '../../auth/hooks/useAuth.js';
import { useFilterParams } from '../../files/hooks/useFilterParams.js';
import { ROLE_LABELS, STATUS_LABELS } from '../adminLabels.js';
import { UserDetailDialog } from '../components/UserDetailDialog.jsx';
import { useAdminUsers, useDeleteUser, useUpdateUser } from '../hooks/useAdmin.js';
import styles from './AdminPages.module.css';

const FILTER_KEYS = ['q', 'status', 'role'];

/** Confirmation text per action — every admin change is deliberate. */
const CONFIRMATIONS = {
  suspend: {
    title: 'ระงับผู้ใช้นี้?',
    label: 'ระงับ',
    body: 'ผู้ใช้จะถูกออกจากระบบทันทีทุกอุปกรณ์ และเข้าใช้งานไม่ได้จนกว่าจะเปิดใช้งานอีกครั้ง',
    changes: { status: 'suspended' },
  },
  activate: {
    title: 'เปิดใช้งานผู้ใช้นี้?',
    label: 'เปิดใช้งาน',
    body: 'ผู้ใช้จะเข้าสู่ระบบได้ตามปกติ',
    changes: { status: 'active' },
  },
  promote: {
    title: 'ตั้งเป็นผู้ดูแลระบบ?',
    label: 'ตั้งเป็น Admin',
    body: 'ผู้ใช้นี้จะจัดการผู้ใช้คนอื่นและดู Activity Log ได้',
    changes: { role: 'admin' },
  },
  demote: {
    title: 'ลดสิทธิ์เป็นผู้ใช้ทั่วไป?',
    label: 'ลดสิทธิ์',
    body: 'ผู้ใช้นี้จะเข้าส่วนผู้ดูแลระบบไม่ได้อีก',
    changes: { role: 'customer' },
  },
  delete: {
    title: 'ลบผู้ใช้นี้ถาวร?',
    label: 'ลบผู้ใช้',
    body: 'ระบบจะคืนสิทธิ์ Google Drive ทุกบัญชีของผู้ใช้ แล้วลบข้อมูลทั้งหมดใน CLOUDEX — กู้คืนไม่ได้ (ไฟล์จริงใน Google Drive ไม่ถูกลบ)',
  },
};

export function AdminUsersPage() {
  useDocumentTitle('Admin · Users');
  const { data: me } = useCurrentUser();
  const [filters, setFilters] = useFilterParams(FILTER_KEYS);
  const users = useAdminUsers(filters);
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const [pending, setPending] = useState(null); // { kind, user }
  const [detailId, setDetailId] = useState(null);

  // Search box → URL, after the admin pauses typing.
  const [search, setSearch] = useState(filters.q ?? '');
  const debounced = useDebouncedValue(search.trim(), 300);
  const publish = useEffectEvent((q) => {
    if (q !== (filters.q ?? '')) setFilters({ q: q || undefined });
  });
  useEffect(() => publish(debounced), [debounced]);

  const confirm = () => {
    const config = CONFIRMATIONS[pending.kind];
    const done = { onSuccess: () => setPending(null) };
    if (pending.kind === 'delete') deleteUser.mutate(pending.user.id, done);
    else updateUser.mutate({ id: pending.user.id, changes: config.changes }, done);
  };
  const busy = updateUser.isPending || deleteUser.isPending;
  const mutationError = updateUser.error ?? deleteUser.error;
  const items = users.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <PageHeader title="ผู้ใช้" description="ค้นหา ระงับ เปลี่ยนสิทธิ์ หรือลบผู้ใช้" />

      <div className={styles.filters} role="group" aria-label="ตัวกรองผู้ใช้">
        <input
          type="search"
          placeholder="ค้นหาอีเมลหรือชื่อ…"
          aria-label="ค้นหาผู้ใช้"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="สถานะ"
          value={filters.status ?? ''}
          onChange={(event) => setFilters({ status: event.target.value || undefined })}
        >
          <option value="">ทุกสถานะ</option>
          <option value="active">ใช้งานได้</option>
          <option value="suspended">ถูกระงับ</option>
        </select>
        <select
          aria-label="สิทธิ์"
          value={filters.role ?? ''}
          onChange={(event) => setFilters({ role: event.target.value || undefined })}
        >
          <option value="">ทุกสิทธิ์</option>
          <option value="customer">Customer</option>
          <option value="admin">Admin</option>
        </select>
      </div>

      {users.isPending && <FullPageSpinner />}
      {users.isError && <Alert>{getErrorMessage(users.error)}</Alert>}
      {users.isSuccess && (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">รายชื่อผู้ใช้</caption>
              <thead>
                <tr>
                  <th scope="col">ผู้ใช้</th>
                  <th scope="col">สิทธิ์</th>
                  <th scope="col">สถานะ</th>
                  <th scope="col">Drive</th>
                  <th scope="col">เข้าระบบล่าสุด</th>
                  <th scope="col">การจัดการ</th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => {
                  const isMe = user.id === me.id;
                  return (
                    <tr key={user.id}>
                      <td>
                        <strong>{user.displayName}</strong>
                        {isMe && ' (คุณ)'}
                        <div className={styles.muted}>{user.email}</div>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${user.role === 'admin' ? styles.admin : ''}`}
                        >
                          {ROLE_LABELS[user.role]}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${user.status === 'active' ? styles.activeBadge : styles.suspended}`}
                        >
                          {STATUS_LABELS[user.status]}
                        </span>
                      </td>
                      <td>{user.driveAccounts}</td>
                      <td>{formatRelativeTime(user.lastLoginAt)}</td>
                      <td>
                        <div className={styles.actions}>
                          <button type="button" onClick={() => setDetailId(user.id)}>
                            ดูรายละเอียด
                          </button>
                          {/* Admins cannot change themselves — the server refuses it too. */}
                          {!isMe && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setPending({
                                    kind: user.status === 'active' ? 'suspend' : 'activate',
                                    user,
                                  })
                                }
                              >
                                {user.status === 'active' ? 'ระงับ' : 'เปิดใช้งาน'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPending({
                                    kind: user.role === 'admin' ? 'demote' : 'promote',
                                    user,
                                  })
                                }
                              >
                                {user.role === 'admin' ? 'ลดสิทธิ์' : 'ตั้งเป็น Admin'}
                              </button>
                              <button
                                type="button"
                                className={styles.danger}
                                onClick={() => setPending({ kind: 'delete', user })}
                              >
                                ลบ
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className={styles.footer}>
            <span className={styles.muted}>แสดง {items.length} คน</span>
            {users.hasNextPage && (
              <Button
                variant="secondary"
                loading={users.isFetchingNextPage}
                onClick={() => users.fetchNextPage()}
              >
                โหลดเพิ่ม
              </Button>
            )}
          </div>
        </>
      )}

      {pending && (
        <ConfirmDialog
          open
          title={CONFIRMATIONS[pending.kind].title}
          confirmLabel={CONFIRMATIONS[pending.kind].label}
          busy={busy}
          onCancel={() => {
            updateUser.reset();
            deleteUser.reset();
            setPending(null);
          }}
          onConfirm={confirm}
        >
          <p>
            <strong>{pending.user.email}</strong>
          </p>
          <p>{CONFIRMATIONS[pending.kind].body}</p>
          {mutationError && <Alert>{getErrorMessage(mutationError)}</Alert>}
        </ConfirmDialog>
      )}

      {detailId && <UserDetailDialog userId={detailId} onClose={() => setDetailId(null)} />}
    </>
  );
}
