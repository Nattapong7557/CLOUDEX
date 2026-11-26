import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { filesApi } from '../api/filesApi.js';

/**
 * Every files query lives under ['files', …], so a sync can refresh all of them at once with
 * `invalidateQueries({ queryKey: ['files'] })`.
 */
export const fileKeys = {
  all: ['files'],
  list: (params) => ['files', 'list', params],
  browse: (params) => ['files', 'browse', params],
};

const PAGE_SIZE = 50;

/**
 * Cursor-paginated file list. Each "load more" appends the next page; the cursor from the server
 * is passed back as-is.
 *
 * `placeholderData: keepPreviousData` keeps the current rows visible while new filter results load,
 * so typing in the search box does not flash an empty table.
 */
export function useFileList(params) {
  return useInfiniteQuery({
    queryKey: fileKeys.list(params),
    queryFn: ({ pageParam }) => filesApi.list({ ...params, limit: PAGE_SIZE, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/** One folder of one account (folder browser). */
export function useFolder(params) {
  return useInfiniteQuery({
    queryKey: fileKeys.browse(params),
    queryFn: ({ pageParam }) => filesApi.browse({ ...params, limit: PAGE_SIZE, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

/** Flattens the loaded pages of an infinite query into one array. */
export const allItems = (data) => data?.pages.flatMap((page) => page.items) ?? [];
