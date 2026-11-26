import { z } from 'zod';

/**
 * Client-side validation mirrors the backend rules so users get instant feedback.
 * It is a UX convenience only — the server validates everything again, because anything that
 * runs in the browser can be bypassed.
 */
export const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_BYTES = 72;
const byteLength = (value) => new TextEncoder().encode(value).length;

const emailField = z.string().trim().min(1, 'กรุณากรอกอีเมล').pipe(z.email('รูปแบบอีเมลไม่ถูกต้อง'));

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'กรุณากรอกรหัสผ่าน'),
});

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, 'กรุณากรอกชื่อที่แสดง').max(100, 'ชื่อยาวเกิน 100 ตัวอักษร'),
    email: emailField,
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `รหัสผ่านต้องมีอย่างน้อย ${PASSWORD_MIN_LENGTH} ตัวอักษร`)
      .refine((value) => byteLength(value) <= PASSWORD_MAX_BYTES, 'รหัสผ่านยาวเกินไป')
      .refine((value) => value.trim().length > 0, 'รหัสผ่านต้องไม่เป็นช่องว่างทั้งหมด'),
    confirmPassword: z.string().min(1, 'กรุณายืนยันรหัสผ่าน'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'รหัสผ่านไม่ตรงกัน',
  });
