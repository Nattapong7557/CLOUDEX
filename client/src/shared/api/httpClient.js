import axios from 'axios';

import { toApiError } from './ApiError.js';

const API_BASE_URL = '/api/v1';
const REQUEST_TIMEOUT_MS = 30_000;

// Requests that must never trigger an automatic refresh (they ARE the auth flow).
const NO_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

/**
 * Creates the Axios instance used by every feature, with transparent session renewal:
 *
 *   request → 401 (access token expired)
 *     → POST /auth/refresh  (browser sends the refresh cookie automatically)
 *     → retry the original request once with the new access cookie
 *     → if refresh fails → notify the app that the session is over
 *
 * SINGLE-FLIGHT: if five requests fail with 401 at the same time, only ONE refresh call is made;
 * the other four wait for it. Without this, five parallel refreshes would race each other — and
 * refresh-token reuse detection on the server would log the user out.
 *
 * Tokens live in httpOnly cookies, so this code never reads or stores a token itself.
 *
 * @param {{ baseURL?: string, adapter?: import('axios').AxiosAdapter }} [options]
 *   `adapter` lets tests replace the network layer.
 */
export function createHttpClient({ baseURL = API_BASE_URL, adapter } = {}) {
  const client = axios.create({
    baseURL,
    adapter,
    withCredentials: true,
    timeout: REQUEST_TIMEOUT_MS,
    headers: { Accept: 'application/json' },
  });

  let refreshInFlight = null;
  let onSessionExpired = () => {};

  const refreshSession = () => {
    refreshInFlight ??= client.post('/auth/refresh').finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  };

  client.interceptors.response.use(
    (response) => response,
    async (error) => {
      const original = error.config;
      const canRefresh =
        error.response?.status === 401 &&
        original &&
        !original.__retried &&
        !NO_REFRESH_PATHS.some((path) => original.url?.startsWith(path));

      if (!canRefresh) throw toApiError(error);

      original.__retried = true;
      try {
        await refreshSession();
      } catch (refreshError) {
        // Another tab refreshed a moment earlier — its new cookies are already in place.
        if (refreshError.code !== 'REFRESH_TOKEN_ROTATED') {
          onSessionExpired();
          throw refreshError;
        }
      }
      return client(original);
    },
  );

  return {
    client,
    /** @param {() => void} handler  Called once a session can no longer be renewed. */
    setSessionExpiredHandler(handler) {
      onSessionExpired = handler;
    },
  };
}

const defaultClient = createHttpClient();

/** App-wide HTTP client. */
export const httpClient = defaultClient.client;
export const setSessionExpiredHandler = defaultClient.setSessionExpiredHandler;
