import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { FullPageSpinner } from '../../../shared/ui/FullPageSpinner.jsx';
import { PageHeader } from '../../../shared/ui/PageHeader.jsx';
import { TextField } from '../../../shared/ui/TextField.jsx';
import { useCurrentUser } from '../../auth/hooks/useAuth.js';
import { PASSWORD_MIN_LENGTH } from '../../auth/schemas.js';
import {
  useChangePassword,
  useSettings,
  useUpdateProfile,
  useUpdateSettings,
} from '../hooks/useSettings.js';
import styles from './SettingsPage.module.css';

const AUTO_SYNC_OPTIONS = [
  [0, 'ปิด (ซิงค์เองเท่านั้น)'],
  [5, 'ทุก 5 นาที'],
  [15, 'ทุก 15 นาที (แนะนำ)'],
  [30, 'ทุก 30 นาที'],
  [60, 'ทุก 1 ชั่วโมง'],
  [180, 'ทุก 3 ชั่วโมง'],
  [360, 'ทุก 6 ชั่วโมง'],
  [720, 'ทุก 12 ชั่วโมง'],
  [1440, 'วันละครั้ง'],
];

const NOTIFICATION_OPTIONS = [
  ['sync_failed', 'ซิงค์ไม่สำเร็จ'],
  ['reauth_required', 'บัญชี Google ต้องเชื่อมต่อใหม่'],
  ['storage_almost_full', 'พื้นที่ Google Drive ใกล้เต็ม (90% ขึ้นไป)'],
  ['upload_succeeded', 'อัปโหลดสำเร็จ'],
  ['upload_failed', 'อัปโหลดไม่สำเร็จ'],
];

export function SettingsPage() {
  useDocumentTitle('Settings');
  const settings = useSettings();

  return (
    <>
      <PageHeader title="Settings" description="ตั้งค่าการใช้งาน CLOUDEX ของคุณ" />
      {settings.isPending && <FullPageSpinner />}
      {settings.isError && <Alert>{getErrorMessage(settings.error)}</Alert>}
      {settings.isSuccess && (
        <div className={styles.sections}>
          <SyncSection settings={settings.data} />
          <NotificationSection settings={settings.data} />
          <ProfileSection />
          <PasswordSection />
        </div>
      )}
    </>
  );
}

/** Changes are saved the moment a control changes — no separate "save" step for simple toggles. */
function SyncSection({ settings }) {
  const update = useUpdateSettings();
  return (
    <section className={styles.card} aria-labelledby="settings-sync">
      <h2 id="settings-sync" className={styles.cardTitle}>
        การซิงค์อัตโนมัติ
      </h2>
      <p className={styles.help}>ระบบจะดึงข้อมูลล่าสุดจาก Google Drive ทุกบัญชีตามรอบที่เลือก</p>
      <label className={styles.select}>
        <span>ความถี่</span>
        <select
          value={settings.autoSyncIntervalMinutes}
          disabled={update.isPending}
          onChange={(event) =>
            update.mutate({ autoSyncIntervalMinutes: Number(event.target.value) })
          }
        >
          {AUTO_SYNC_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <SaveState mutation={update} />
    </section>
  );
}

function NotificationSection({ settings }) {
  const update = useUpdateSettings();
  return (
    <section className={styles.card} aria-labelledby="settings-notifications">
      <h2 id="settings-notifications" className={styles.cardTitle}>
        การแจ้งเตือน
      </h2>
      <p className={styles.help}>เลือกเรื่องที่ต้องการให้แจ้งเตือนที่ไอคอนกระดิ่ง</p>
      <fieldset className={styles.checks} disabled={update.isPending}>
        <legend className="visually-hidden">ประเภทการแจ้งเตือน</legend>
        {NOTIFICATION_OPTIONS.map(([type, label]) => (
          <label key={type} className={styles.check}>
            <input
              type="checkbox"
              checked={settings.notificationPrefs[type]}
              onChange={(event) =>
                update.mutate({ notificationPrefs: { [type]: event.target.checked } })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <SaveState mutation={update} />
    </section>
  );
}

function ProfileSection() {
  const { data: user } = useCurrentUser();
  const update = useUpdateProfile();
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm({
    resolver: zodResolver(
      z.object({ displayName: z.string().trim().min(1, 'กรุณากรอกชื่อ').max(100, 'ชื่อยาวเกินไป') }),
    ),
    defaultValues: { displayName: user.displayName },
  });

  const submit = handleSubmit((values) =>
    update.mutate(values, { onSuccess: (saved) => reset({ displayName: saved.displayName }) }),
  );

  return (
    <section className={styles.card} aria-labelledby="settings-profile">
      <h2 id="settings-profile" className={styles.cardTitle}>
        โปรไฟล์
      </h2>
      <form onSubmit={submit} noValidate className={styles.form}>
        <TextField label="อีเมล" value={user.email} readOnly disabled />
        <TextField
          label="ชื่อที่แสดง"
          error={errors.displayName?.message}
          {...register('displayName')}
        />
        <div>
          <Button type="submit" loading={update.isPending} disabled={!isDirty}>
            บันทึกโปรไฟล์
          </Button>
        </div>
        <SaveState mutation={update} />
      </form>
    </section>
  );
}

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'กรุณากรอกรหัสผ่านปัจจุบัน'),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `รหัสผ่านใหม่ต้องมีอย่างน้อย ${PASSWORD_MIN_LENGTH} ตัวอักษร`),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'รหัสผ่านไม่ตรงกัน',
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม',
  });

function PasswordSection() {
  const change = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const submit = handleSubmit(({ currentPassword, newPassword }) =>
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => reset(),
        onError: (error) => {
          if (error.code === 'CURRENT_PASSWORD_INCORRECT') {
            setError('currentPassword', { message: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' }, { shouldFocus: true });
          }
        },
      },
    ),
  );

  return (
    <section className={styles.card} aria-labelledby="settings-password">
      <h2 id="settings-password" className={styles.cardTitle}>
        เปลี่ยนรหัสผ่าน
      </h2>
      <p className={styles.help}>เพื่อความปลอดภัย อุปกรณ์อื่นทุกเครื่องจะถูกออกจากระบบหลังเปลี่ยนรหัสผ่าน</p>
      <form onSubmit={submit} noValidate className={styles.form}>
        <TextField
          label="รหัสผ่านปัจจุบัน"
          type="password"
          autoComplete="current-password"
          revealable
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <TextField
          label="รหัสผ่านใหม่"
          type="password"
          autoComplete="new-password"
          revealable
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <TextField
          label="ยืนยันรหัสผ่านใหม่"
          type="password"
          autoComplete="new-password"
          revealable
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <div>
          <Button type="submit" loading={change.isPending}>
            เปลี่ยนรหัสผ่าน
          </Button>
        </div>
        {change.isSuccess && <Alert tone="success">เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นถูกออกจากระบบ</Alert>}
        {change.isError && change.error.code !== 'CURRENT_PASSWORD_INCORRECT' && (
          <Alert>{getErrorMessage(change.error)}</Alert>
        )}
      </form>
    </section>
  );
}

function SaveState({ mutation }) {
  if (mutation.isError) return <Alert>{getErrorMessage(mutation.error)}</Alert>;
  if (mutation.isSuccess) {
    return (
      <p className={styles.saved} role="status">
        บันทึกแล้ว
      </p>
    );
  }
  return null;
}
