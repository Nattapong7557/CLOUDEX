import { errorResponse } from '../../docs/schemas.js';
import { ACCESS_TOKEN_COOKIE } from '../../middlewares/authenticate.js';
import {
  AuthUserResponseSchema,
  ChangePasswordBodySchema,
  LoginBodySchema,
  RegisterBodySchema,
} from './auth.schemas.js';

const SESSION_COOKIES_NOTE =
  'On success the server sets two httpOnly cookies: `cx_at` (access token, path /api) and `cx_rt` (refresh token, path /api/v1/auth). Tokens are never returned in the body.';

const userResponse = (description) => ({
  description,
  content: { 'application/json': { schema: AuthUserResponseSchema } },
});

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
export function registerAuthDocs(registry) {
  registry.registerComponent('securitySchemes', 'cookieAuth', {
    type: 'apiKey',
    in: 'cookie',
    name: ACCESS_TOKEN_COOKIE,
    description: 'Access token cookie, set automatically by /auth/login or /auth/register.',
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/register',
    tags: ['Auth'],
    summary: 'Create a customer account and start a session',
    description: SESSION_COOKIES_NOTE,
    request: { body: { content: { 'application/json': { schema: RegisterBodySchema } } } },
    responses: {
      201: userResponse('Account created, session cookies set'),
      400: errorResponse('Validation failed (weak password, invalid email, unknown field…)'),
      409: errorResponse('EMAIL_TAKEN — the email is already registered'),
      429: errorResponse('Too many attempts'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/login',
    tags: ['Auth'],
    summary: 'Log in with email and password',
    description: SESSION_COOKIES_NOTE,
    request: { body: { content: { 'application/json': { schema: LoginBodySchema } } } },
    responses: {
      200: userResponse('Logged in, session cookies set'),
      400: errorResponse('Validation failed'),
      401: errorResponse('INVALID_CREDENTIALS — same message for unknown email and wrong password'),
      403: errorResponse('ACCOUNT_SUSPENDED'),
      429: errorResponse('Too many attempts — try again later'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/refresh',
    tags: ['Auth'],
    summary: 'Rotate the session: exchange the refresh cookie for new tokens',
    description:
      'Reads the `cx_rt` cookie. Each refresh token works once; replaying an old one revokes the whole session (REFRESH_TOKEN_REUSED).',
    responses: {
      200: userResponse('New session cookies set'),
      401: errorResponse(
        'REFRESH_TOKEN_MISSING | INVALID_REFRESH_TOKEN | SESSION_EXPIRED | REFRESH_TOKEN_REUSED | REFRESH_TOKEN_ROTATED',
      ),
      403: errorResponse('ACCOUNT_SUSPENDED'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/logout',
    tags: ['Auth'],
    summary: 'End the current session',
    description: 'Revokes the refresh token family and clears both cookies. Always succeeds.',
    responses: { 204: { description: 'Logged out' } },
  });

  registry.registerPath({
    method: 'get',
    path: '/auth/me',
    tags: ['Auth'],
    summary: 'Get the currently logged-in user',
    security: [{ cookieAuth: [] }],
    responses: {
      200: userResponse('The current user'),
      401: errorResponse('UNAUTHORIZED | TOKEN_EXPIRED | INVALID_TOKEN'),
      403: errorResponse('ACCOUNT_SUSPENDED'),
    },
  });

  registerChangePasswordDocs(registry);
}

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
function registerChangePasswordDocs(registry) {
  registry.registerPath({
    method: 'post',
    path: '/auth/password',
    tags: ['Auth'],
    summary: 'Change my password — signs out every other session',
    description:
      'Requires the current password. All refresh tokens of the user are revoked; this browser receives a fresh session.',
    security: [{ cookieAuth: [] }],
    request: { body: { content: { 'application/json': { schema: ChangePasswordBodySchema } } } },
    responses: {
      200: userResponse('Password changed, new session cookies set'),
      400: errorResponse('CURRENT_PASSWORD_INCORRECT | PASSWORD_UNCHANGED | weak new password'),
      401: errorResponse('Not logged in'),
      429: errorResponse('Too many attempts'),
    },
  });
}
