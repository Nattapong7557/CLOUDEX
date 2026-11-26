import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '../../../shared/api/ApiError.js';
import { renderWithProviders } from '../../../test/renderWithProviders.jsx';
import { authApi } from '../api/authApi.js';
import { RegisterForm } from './RegisterForm.jsx';

const PASSWORD = 'correct horse battery staple';

async function fillForm(user, { confirm = PASSWORD, password = PASSWORD } = {}) {
  await user.type(screen.getByLabelText('ชื่อที่แสดง'), 'Somchai');
  await user.type(screen.getByLabelText('อีเมล'), 'somchai@example.com');
  await user.type(screen.getByLabelText('รหัสผ่าน'), password);
  await user.type(screen.getByLabelText('ยืนยันรหัสผ่าน'), confirm);
  await user.click(screen.getByRole('button', { name: 'สมัครสมาชิก' }));
}

function renderForm() {
  const onSuccess = vi.fn();
  renderWithProviders([{ path: '/', element: <RegisterForm onSuccess={onSuccess} /> }]);
  return { onSuccess, user: userEvent.setup() };
}

describe('RegisterForm', () => {
  it('rejects a password shorter than 12 characters before calling the API', async () => {
    const spy = vi.spyOn(authApi, 'register');
    const { user } = renderForm();

    await fillForm(user, { password: 'short-pass', confirm: 'short-pass' });

    expect(await screen.findByText('รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('rejects mismatched password confirmation', async () => {
    const { user } = renderForm();

    await fillForm(user, { confirm: 'a different passphrase' });

    expect(await screen.findByText('รหัสผ่านไม่ตรงกัน')).toBeInTheDocument();
  });

  it('never sends confirmPassword to the server', async () => {
    const spy = vi.spyOn(authApi, 'register').mockResolvedValue({ id: 'u1' });
    const { user, onSuccess } = renderForm();

    await fillForm(user);

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toEqual({
      displayName: 'Somchai',
      email: 'somchai@example.com',
      password: PASSWORD,
    });
  });

  it('shows EMAIL_TAKEN under the email field', async () => {
    vi.spyOn(authApi, 'register').mockRejectedValue(
      new ApiError({ status: 409, code: 'EMAIL_TAKEN', message: 'taken' }),
    );
    const { user } = renderForm();

    await fillForm(user);

    expect(await screen.findByText('อีเมลนี้ถูกใช้สมัครแล้ว')).toBeInTheDocument();
    expect(screen.getByLabelText('อีเมล')).toHaveAttribute('aria-invalid', 'true');
  });
});
