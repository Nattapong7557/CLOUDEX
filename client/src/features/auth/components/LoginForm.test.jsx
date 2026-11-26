import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '../../../shared/api/ApiError.js';
import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { authApi } from '../api/authApi.js';
import { LoginForm } from './LoginForm.jsx';

const USER = { id: 'u1', email: 'somchai@example.com', displayName: 'Somchai', role: 'customer' };

function renderForm(onSuccess = vi.fn()) {
  renderWithProviders([{ path: '/', element: <LoginForm onSuccess={onSuccess} /> }]);
  return { onSuccess, user: userEvent.setup() };
}

describe('LoginForm', () => {
  it('shows Thai validation messages and does not call the API when fields are empty', async () => {
    const loginSpy = vi.spyOn(authApi, 'login');
    const { user } = renderForm();

    await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));

    expect(await screen.findByText('กรุณากรอกอีเมล')).toBeInTheDocument();
    expect(screen.getByText('กรุณากรอกรหัสผ่าน')).toBeInTheDocument();
    expect(screen.getByLabelText('อีเมล')).toHaveAttribute('aria-invalid', 'true');
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('submits the credentials and reports success', async () => {
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue(USER);
    const { user, onSuccess } = renderForm();

    await user.type(screen.getByLabelText('อีเมล'), 'somchai@example.com');
    await user.type(screen.getByLabelText('รหัสผ่าน'), 'correct horse battery staple');
    await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(loginSpy.mock.calls[0][0]).toEqual({
      email: 'somchai@example.com',
      password: 'correct horse battery staple',
    });
  });

  it('shows a friendly Thai message for wrong credentials', async () => {
    vi.spyOn(authApi, 'login').mockRejectedValue(
      new ApiError({ status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid' }),
    );
    const { user, onSuccess } = renderForm();

    await user.type(screen.getByLabelText('อีเมล'), 'somchai@example.com');
    await user.type(screen.getByLabelText('รหัสผ่าน'), 'wrong password');
    await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('lets the user reveal the password', async () => {
    const { user } = renderForm();
    const password = screen.getByLabelText('รหัสผ่าน');

    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'แสดงรหัสผ่าน' }));
    expect(password).toHaveAttribute('type', 'text');
  });
});
