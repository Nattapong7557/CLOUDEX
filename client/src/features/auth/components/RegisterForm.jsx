import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { TextField } from '../../../shared/ui/TextField.jsx';
import { useRegister } from '../hooks/useAuth.js';
import { PASSWORD_MIN_LENGTH, registerSchema } from '../schemas.js';
import styles from './AuthForm.module.css';

/**
 * @param {{ onSuccess?: (user: import('../api/authApi.js').PublicUser) => void }} props
 *   Optional — navigation after registering is handled by the route guard.
 */
export function RegisterForm({ onSuccess }) {
  const registerUser = useRegister();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: '', password: '', confirmPassword: '' },
  });

  const submit = handleSubmit(({ displayName, email, password }) =>
    registerUser.mutate(
      { displayName, email, password }, // confirmPassword never leaves the browser
      {
        onSuccess,
        onError: (error) => {
          // Show "email taken" right under the email field instead of in a generic banner.
          if (error.code === 'EMAIL_TAKEN') {
            setError('email', { message: getErrorMessage(error) }, { shouldFocus: true });
          }
        },
      },
    ),
  );

  const bannerError = registerUser.isError && registerUser.error.code !== 'EMAIL_TAKEN';

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {bannerError && <Alert>{getErrorMessage(registerUser.error)}</Alert>}

      <TextField
        label="ชื่อที่แสดง"
        autoComplete="name"
        error={errors.displayName?.message}
        {...register('displayName')}
      />
      <TextField
        label="อีเมล"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <TextField
        label="รหัสผ่าน"
        type="password"
        autoComplete="new-password"
        revealable
        hint={`อย่างน้อย ${PASSWORD_MIN_LENGTH} ตัวอักษร — ใช้วลียาว ๆ จำง่ายกว่าและปลอดภัยกว่า`}
        error={errors.password?.message}
        {...register('password')}
      />
      <TextField
        label="ยืนยันรหัสผ่าน"
        type="password"
        autoComplete="new-password"
        revealable
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />

      <Button type="submit" loading={registerUser.isPending} fullWidth>
        สมัครสมาชิก
      </Button>
    </form>
  );
}
