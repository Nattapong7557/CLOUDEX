import { z } from '../../docs/zod.js';

/** Allow-list of what a client may see about a linked account. Tokens never leave the server. */
export const PublicGoogleAccountSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    displayName: z.string(),
    status: z.enum(['active', 'reauth_required', 'error']),
    quota: z.object({
      scope: z.enum(['personal', 'organization', 'unlimited']).nullable().openapi({
        description:
          "personal = the user's own plan; organization = shared pool of a Workspace (usedBytes is this user's Drive usage, no per-user limit); unlimited = no limit. null = not read yet.",
      }),
      usedBytes: z.number().nullable(),
      limitBytes: z
        .number()
        .nullable()
        .openapi({ description: 'Only set when a meaningful per-user limit exists' }),
    }),
    lastSyncedAt: z.iso.datetime().nullable(),
    connectedAt: z.iso.datetime(),
  })
  .openapi('GoogleAccount');

/** @param {import('./googleAccounts.repository.js').GoogleAccount} account */
export function toPublicGoogleAccount(account) {
  return {
    id: account.id,
    email: account.email,
    displayName: account.displayName ?? account.email,
    status: account.status,
    quota: {
      scope: account.quotaScope,
      usedBytes: account.quotaUsedBytes,
      limitBytes: account.quotaLimitBytes,
    },
    lastSyncedAt: account.lastSyncedAt ? account.lastSyncedAt.toISOString() : null,
    connectedAt: account.createdAt.toISOString(),
  };
}
