import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { Icon } from '../../../shared/ui/Icon.jsx';
import { useConnectDrive } from '../hooks/useDrives.js';

/** Starts linking a new Google account. Reused on My Drives and on the Dashboard. */
export function ConnectDriveButton({ variant = 'primary' }) {
  const connect = useConnectDrive();

  return (
    <>
      <Button
        variant={variant}
        icon={<Icon name="plus" />}
        loading={connect.isPending || connect.isSuccess /* stays busy while the page leaves */}
        onClick={() => connect.mutate({})}
      >
        เชื่อมบัญชี Google
      </Button>
      {connect.isError && <Alert>{getErrorMessage(connect.error)}</Alert>}
    </>
  );
}
