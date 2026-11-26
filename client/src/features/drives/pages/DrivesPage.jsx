import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog.jsx';
import { EmptyState } from '../../../shared/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { ConnectDriveButton } from '../components/ConnectDriveButton.jsx';
import { DriveAccountCard } from '../components/DriveAccountCard.jsx';
import { readConnectResult } from '../connectResult.js';
import { useConnectDrive, useDisconnectDrive, useDriveAccounts } from '../hooks/useDrives.js';
import styles from './DrivesPage.module.css';

export function DrivesPage() {
  useDocumentTitle('My Drives');
  const accounts = useDriveAccounts();
  const reconnect = useConnectDrive();
  const disconnect = useDisconnectDrive();
  const [pendingRemoval, setPendingRemoval] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const connectResult = readConnectResult(searchParams);

  const dismissResult = () => setSearchParams({}, { replace: true });

  const confirmRemoval = () =>
    disconnect.mutate(pendingRemoval.id, { onSuccess: () => setPendingRemoval(null) });

  return (
    <>
      <PageHeader
        title="My Drives"
        description="บัญชี Google Drive ที่เชื่อมกับ CLOUDEX — เชื่อมได้หลายบัญชี"
        actions={<ConnectDriveButton />}
      />

      {connectResult && (
        <div className={styles.banner}>
          <Alert tone={connectResult.tone}>
            {connectResult.message}{' '}
            <button type="button" className={styles.dismiss} onClick={dismissResult}>
              ปิด
            </button>
          </Alert>
        </div>
      )}

      {accounts.isPending && <FullPageSpinner label="กำลังโหลดบัญชี…" />}
      {accounts.isError && <Alert>{getErrorMessage(accounts.error)}</Alert>}

      {accounts.isSuccess && accounts.data.length === 0 && (
        <EmptyState
          icon="drive"
          title="ยังไม่ได้เชื่อมบัญชี Google Drive"
          description="กดปุ่มด้านล่าง แล้วเลือกบัญชี Google ที่ต้องการ ระบบจะขอสิทธิ์เข้าถึง Drive ของบัญชีนั้น"
          action={<ConnectDriveButton />}
        />
      )}

      {accounts.isSuccess && accounts.data.length > 0 && (
        <ul className={styles.grid}>
          {accounts.data.map((account, index) => (
            <li key={account.id}>
              <DriveAccountCard
                account={account}
                colorIndex={index}
                actions={
                  <>
                    {account.status === 'reauth_required' && (
                      <Button
                        loading={
                          reconnect.isPending && reconnect.variables?.loginHint === account.email
                        }
                        onClick={() => reconnect.mutate({ loginHint: account.email })}
                      >
                        เชื่อมต่อใหม่
                      </Button>
                    )}
                    {account.status === 'active' && (
                      <Link to={`/drives/${account.id}`} className={styles.openLink}>
                        เปิดดูไฟล์
                      </Link>
                    )}
                    <Button variant="ghost" onClick={() => setPendingRemoval(account)}>
                      ยกเลิกการเชื่อมต่อ
                    </Button>
                  </>
                }
              />
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingRemoval !== null}
        title="ยกเลิกการเชื่อมต่อบัญชีนี้?"
        confirmLabel="ยกเลิกการเชื่อมต่อ"
        busy={disconnect.isPending}
        onCancel={() => {
          disconnect.reset();
          setPendingRemoval(null);
        }}
        onConfirm={confirmRemoval}
      >
        <p>
          CLOUDEX จะคืนสิทธิ์การเข้าถึง <strong>{pendingRemoval?.email}</strong> ให้ Google
          และลบรายการไฟล์ที่บันทึกไว้ของบัญชีนี้ — ไฟล์จริงใน Google Drive จะไม่ถูกลบ
        </p>
        {disconnect.isError && <Alert>{getErrorMessage(disconnect.error)}</Alert>}
      </ConfirmDialog>
    </>
  );
}
