import { z } from '../../docs/zod.js';
import { AuditAction } from '../activity/activityLogger.js';

const iso = (date) => (date ? date.toISOString() : null);
const paging = {
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(500).optional(),
};

export const UserIdParamsSchema = z.object({ id: z.uuid() });

export const ListUsersQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .openapi({ description: 'Email or name contains' }),
    status: z.enum(['active', 'suspended']).optional(),
    role: z.enum(['customer', 'admin']).optional(),
    ...paging,
  })
  .strict();

export const UpdateUserBodySchema = z
  .object({
    status: z.enum(['active', 'suspended']).optional(),
    role: z.enum(['customer', 'admin']).optional(),
  })
  .strict()
  .refine((body) => body.status !== undefined || body.role !== undefined, {
    message: 'Send status and/or role',
  })
  .openapi('AdminUpdateUserRequest');

export const ListActivityQuerySchema = z
  .object({
    userId: z.uuid().optional(),
    action: z.enum(Object.values(AuditAction)).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    ...paging,
  })
  .strict();

export const AdminUserSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    displayName: z.string(),
    role: z.enum(['customer', 'admin']),
    status: z.enum(['active', 'suspended']),
    driveAccounts: z.number().int(),
    lastLoginAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .openapi('AdminUser');

export const AdminDriveAccountSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    status: z.enum(['active', 'reauth_required', 'error']),
    storageScope: z.enum(['personal', 'organization', 'unlimited']).nullable(),
    fileCount: z.number().int().openapi({ description: 'A count only — never names' }),
    lastSyncedAt: z.iso.datetime().nullable(),
    connectedAt: z.iso.datetime(),
  })
  .openapi('AdminDriveAccount');

export const ActivityEntrySchema = z
  .object({
    id: z.string(),
    userId: z.uuid().nullable(),
    userEmail: z.email().nullable(),
    action: z.string(),
    targetType: z.string().nullable(),
    targetId: z.string().nullable(),
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
    metadata: z.record(z.string(), z.unknown()),
    createdAt: z.iso.datetime(),
  })
  .openapi('ActivityEntry');

export const toPublicAdminUser = (user) => ({
  ...user,
  lastLoginAt: iso(user.lastLoginAt),
  createdAt: iso(user.createdAt),
});

export const toPublicDriveAccount = (account) => ({
  ...account,
  lastSyncedAt: iso(account.lastSyncedAt),
  connectedAt: iso(account.connectedAt),
});

export const toPublicActivity = (entry) => ({ ...entry, createdAt: iso(entry.createdAt) });
