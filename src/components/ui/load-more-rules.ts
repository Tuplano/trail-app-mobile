/** What a list needs to know of its query (useInfiniteQuery gives all of it). */
export type PagedList = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => Promise<unknown>;
};

/**
 * Whether reaching the end of a list should load the next page. Not after a
 * failed try: the spinner going away changes the list's height, which React
 * Native reports as reaching the end again, so it would ask for ever. The
 * footer's "Try again" (or pulling down) starts it again.
 */
export function shouldLoadMore(list: PagedList): boolean {
  return list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError;
}
