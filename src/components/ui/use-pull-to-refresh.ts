import { useState } from 'react';

/**
 * The spinner of pulling a list down, shown only for a pull. Lists also load
 * again by themselves (after an upload, or while a photo is processed); with
 * the query's own "refetching" the spinner would pop up and push the list down
 * each time.
 */
export function usePullToRefresh(refetch: () => Promise<unknown>): {
  refreshing: boolean;
  onRefresh: () => void;
} {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    refetch()
      .catch((e: unknown) => console.warn('Could not refresh the list', e))
      .finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
