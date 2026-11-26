import { httpClient } from '../../../shared/api/httpClient.js';

const unwrapUser = (response) => response.data.data.user;

/**
 * Thin wrapper over the backend Auth API. Returns plain data, throws ApiError.
 * Session tokens are handled by the browser (httpOnly cookies) — never touched here.
 */
export const authApi = {
  /** @returns {Promise<PublicUser>} */
  me: () => httpClient.get('/auth/me').then(unwrapUser),

  /** @param {{ email: string, password: string }} credentials */
  login: (credentials) => httpClient.post('/auth/login', credentials).then(unwrapUser),

  /** @param {{ email: string, password: string, displayName: string }} input */
  register: (input) => httpClient.post('/auth/register', input).then(unwrapUser),

  logout: () => httpClient.post('/auth/logout').then(() => undefined),
};

/**
 * @typedef {object} PublicUser
 * @property {string} id
 * @property {string} email
 * @property {string} displayName
 * @property {'customer'|'admin'} role
 * @property {'active'|'suspended'} status
 * @property {string | null} lastLoginAt
 * @property {string} createdAt
 */
