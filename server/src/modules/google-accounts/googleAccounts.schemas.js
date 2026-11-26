import { z } from '../../docs/zod.js';
import { PublicGoogleAccountSchema } from './googleAccounts.presenter.js';

export const ConnectBodySchema = z
  .object({
    loginHint: z
      .email()
      .optional()
      .openapi({ description: 'Pre-select this Google account (used when reconnecting)' }),
  })
  .strict()
  .openapi('ConnectGoogleAccountRequest');

export const AccountIdParamsSchema = z.object({ id: z.uuid() });

/** Google appends these to the redirect. Anything unexpected is ignored, never trusted. */
export const OAuthCallbackQuerySchema = z.object({
  state: z.string().max(200).optional(),
  code: z.string().max(2048).optional(),
  error: z.string().max(200).optional(),
});

export const ConnectResponseSchema = z.object({
  data: z.object({ authorizationUrl: z.url() }),
});

export const AccountListResponseSchema = z.object({
  data: z.object({ accounts: z.array(PublicGoogleAccountSchema) }),
});
