import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { Dialog, DialogActions } from '../../../shared/ui/Dialog.jsx';
import { TextField } from '../../../shared/ui/TextField.jsx';
import { useUpdateFile } from '../hooks/useFileOperations.js';

/* Same rules as the server: 1–255 characters, no control characters. */
const renameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'กรุณากรอกชื่อ')
    .max(255, 'ชื่อยาวเกิน 255 ตัวอักษร')
    // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
    .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'ชื่อมีอักขระที่ใช้ไม่ได้'),
});

/** @param {{ file: import('../api/filesApi.js').DriveFileItem, onClose: () => void }} props */
export function RenameDialog({ file, onClose }) {
  const updateFile = useUpdateFile();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(renameSchema), defaultValues: { name: file.name } });

  const submit = handleSubmit(({ name }) =>
    updateFile.mutate({ fileId: file.id, changes: { name } }, { onSuccess: onClose }),
  );

  return (
    <Dialog open title="เปลี่ยนชื่อ" onClose={onClose} dismissible={!updateFile.isPending}>
      <form onSubmit={submit} noValidate>
        {updateFile.isError && <Alert>{getErrorMessage(updateFile.error)}</Alert>}
        <TextField label="ชื่อใหม่" autoFocus error={errors.name?.message} {...register('name')} />
        <DialogActions>
          <Button variant="secondary" onClick={onClose} disabled={updateFile.isPending}>
            ยกเลิก
          </Button>
          <Button type="submit" loading={updateFile.isPending}>
            บันทึก
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
