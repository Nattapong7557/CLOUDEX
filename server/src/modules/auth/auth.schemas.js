import { z } from '../../docs/zod.js';
import { passwordSchema } from '../../security/passwordPolicy.js';
import { PublicUserSchema } from '../users/users.presenter.js';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Must be a valid email address'))
  .openapi({ example: 'somchai@example.com' });

/**
 * `.strict()` rejects any field not declared here. Sending `{ "role": "admin" }` to register
 * therefore fails with 400 instead of being silently ignored — explicit is safer.
 */
export const RegisterBodySchema = z
  .object({
    email: emailSchema,
    password: passwordSchema.openapi({ example: 'correct horse battery staple' }),
    displayName: z.string().trim().min(1).max(100).openapi({ example: 'Somchai' }),
  })
  .strict()
  .openapi('RegisterRequest');

export const LoginBodySchema = z
  .object({
    email: emailSchema,
    // No strength rules on login — only a sane upper bound to keep bcrypt cheap.
    password: z.string().min(1).max(200).openapi({ example: 'correct horse battery staple' }),
  })
  .strict()
  .openapi('LoginRequest');

export const AuthUserResponseSchema = z.object({ data: z.object({ user: PublicUserSchema }) });

export const ChangePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: passwordSchema,
  })
  .strict()
  .openapi('ChangePasswordRequest');
