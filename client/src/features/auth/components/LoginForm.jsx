import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { getErrorMessage } from '../../../shared/api/errorMessages.js';
import { Alert } from '../../../shared/ui/Alert.jsx';
import { Button } from '../../../shared/ui/Button.jsx';
import { TextField } from '../../../shared/ui/TextField.jsx';
import { useLogin } from '../hooks/useAuth.js';
import { loginSchema } from '../schemas.js';
import styles from './AuthForm.module.css';

/**
 * @param {{ onSuccess?: (user: import('../api/authApi.js').PublicUser) => void }} props
 *   Optional — navigation after login is handled by the route guard.
 */
export function LoginForm({ onSuccess }) {
  const login = useLogin();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const submit = handleSubmit((values) => login.mutate(values, { onSuccess }));

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {login.isError && <Alert>{getErrorMessage(login.error)}</Alert>}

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
        autoComplete="current-password"
        revealable
        error={errors.password?.message}
        {...register('password')}
      />

      <Button type="submit" loading={login.isPending} fullWidth>
        เข้าสู่ระบบ
      </Button>
    </form>
  );
}
