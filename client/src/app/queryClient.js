import { QueryClient } from '@tanstack/react-query';

const MAX_RETRIES = 2;

/**
 * Retry only failures that may succeed on a second try (network hiccup, 5xx).
 * A 4xx means the request itself is wrong — retrying would just repeat the same error.
 */
function shouldRetry(failureCount, error) {
  const transient = error?.status === 0 || error?.status >= 500;
  return transient && failureCount < MAX_RETRIES;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30 * 1000, retry: shouldRetry },
      mutations: { retry: false },
    },
  });
}
