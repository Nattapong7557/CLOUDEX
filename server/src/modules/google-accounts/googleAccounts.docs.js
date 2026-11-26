import { errorResponse } from '../../docs/schemas.js';
import {
  AccountIdParamsSchema,
  AccountListResponseSchema,
  ConnectBodySchema,
  ConnectResponseSchema,
} from './googleAccounts.schemas.js';

const json = (schema) => ({ content: { 'application/json': { schema } } });

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
export function registerGoogleAccountsDocs(registry) {
  registry.registerPath({
    method: 'get',
    path: '/google-accounts',
    tags: ['Google Accounts'],
    summary: "List the current user's linked Google Drive accounts",
    security: [{ cookieAuth: [] }],
    responses: {
      200: {
        description: 'Linked accounts (tokens are never included)',
        ...json(AccountListResponseSchema),
      },
      401: errorResponse('Not logged in'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/google-accounts/connect',
    tags: ['Google Accounts'],
    summary: 'Start linking a Google account (OAuth 2.0 + PKCE)',
    description:
      'Returns the Google consent URL. The browser must navigate to it. Also sets a short-lived `cx_oauth` cookie that binds the flow to this browser.',
    security: [{ cookieAuth: [] }],
    request: { body: json(ConnectBodySchema) },
    responses: {
      200: {
        description: 'Navigate the browser to authorizationUrl',
        ...json(ConnectResponseSchema),
      },
      401: errorResponse('Not logged in'),
      429: errorResponse('Too many attempts'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/google-accounts/oauth/callback',
    tags: ['Google Accounts'],
    summary: 'OAuth redirect target (called by Google, not by API clients)',
    description:
      'Always answers with a 303 redirect to `/drives?connect=success` or `/drives?connect=error&reason=<CODE>` where CODE is one of STATE_MISMATCH, STATE_INVALID, STATE_EXPIRED, ACCESS_DENIED, GOOGLE_ERROR, CODE_EXCHANGE_FAILED, DRIVE_PERMISSION_DENIED, MISSING_REFRESH_TOKEN, INTERNAL_ERROR.',
    responses: { 303: { description: 'Redirect back to the web app' } },
  });

  registry.registerPath({
    method: 'delete',
    path: '/google-accounts/{id}',
    tags: ['Google Accounts'],
    summary: 'Unlink a Google account (revokes access at Google, deletes cached metadata)',
    security: [{ cookieAuth: [] }],
    request: { params: AccountIdParamsSchema },
    responses: {
      204: { description: 'Unlinked' },
      401: errorResponse('Not logged in'),
      404: errorResponse('No such account for this user'),
    },
  });
}
