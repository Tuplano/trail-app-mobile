import { type PagedList, shouldLoadMore } from '../load-more-rules';

const list = (over: Partial<PagedList> = {}): PagedList => ({
  hasNextPage: true,
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  fetchNextPage: async () => {},
  ...over,
});

describe('shouldLoadMore', () => {
  it('loads the next page when there is one', () => {
    expect(shouldLoadMore(list())).toBe(true);
    expect(shouldLoadMore(list({ hasNextPage: false }))).toBe(false);
  });

  it('asks once while a page is loading', () => {
    expect(shouldLoadMore(list({ isFetchingNextPage: true }))).toBe(false);
  });

  it('waits for a tap after a failure, rather than asking for ever', () => {
    expect(shouldLoadMore(list({ isFetchNextPageError: true }))).toBe(false);
  });
});
