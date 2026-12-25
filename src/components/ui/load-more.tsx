import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { useColors } from '@/theme/use-colors';

import { type PagedList, shouldLoadMore } from './load-more-rules';
import { Text } from './text';

/**
 * The end of a list that loads a page at a time: a spinner while the next page
 * loads, or a way to try again when it didn't. Nothing otherwise.
 */
export function LoadMoreFooter({ list }: { list: PagedList }) {
  const colors = useColors();
  if (list.isFetchingNextPage) {
    return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  }
  if (!list.isFetchNextPageError) return null;
  return (
    <Pressable
      onPress={() => void list.fetchNextPage()}
      accessibilityRole="button"
      style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
      <Text variant="small" color="muted2" style={styles.words}>
        Couldn&apos;t load more.{' '}
        <Text variant="small" color="accentText">
          Try again
        </Text>
      </Text>
    </Pressable>
  );
}

/** For a list's onEndReached. */
export function loadMore(list: PagedList): void {
  if (shouldLoadMore(list)) void list.fetchNextPage();
}

const styles = StyleSheet.create({
  spinner: {
    marginVertical: 24,
  },
  retry: {
    minHeight: 44,
    marginVertical: 14,
    paddingHorizontal: 22,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  words: {
    textAlign: 'center',
  },
});
