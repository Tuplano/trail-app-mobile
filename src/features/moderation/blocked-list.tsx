import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { errorMessage, NO_SIGNAL_MESSAGE } from '@/api/errors';
import { Prohibit } from '@/components/ui/icons';
import { Notice } from '@/components/ui/notice';
import { Text } from '@/components/ui/text';
import { PersonRow } from '@/features/people/person-row';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { type BlockedPerson, unblockPerson, useBlockedPeople } from './moderation-api';
import { unblockQuestion } from './moderation-rules';

/**
 * The people you blocked, from Settings, laid out like the follow lists, each
 * with a button to unblock them. Their profile doesn't open: it isn't there
 * for you until you unblock them.
 */
export function BlockedList() {
  const colors = useColors();
  const list = useBlockedPeople();
  const online = useSyncStatusStore((s) => s.online) !== false;
  // A ref, because a second quick tap comes before the screen shows it's busy.
  const working = useRef(false);
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const people = list.data?.pages.flatMap((page) => page.items) ?? [];

  const unblock = async (person: BlockedPerson) => {
    if (working.current) return;
    working.current = true;
    setUnblocking(person.id);
    try {
      await unblockPerson(person.id);
    } catch (error) {
      Alert.alert(`Couldn't unblock ${person.displayName}`, errorMessage(error));
    } finally {
      working.current = false;
      setUnblocking(null);
    }
  };

  const confirmUnblock = (person: BlockedPerson) => {
    if (working.current) return;
    if (!online) {
      Alert.alert(`Couldn't unblock ${person.displayName}`, NO_SIGNAL_MESSAGE);
      return;
    }
    const { title, body } = unblockQuestion(person.displayName);
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unblock', onPress: () => void unblock(person) },
    ]);
  };

  const empty = list.isPending ? (
    online ? (
      <ActivityIndicator color={colors.accent} style={styles.spinner} />
    ) : (
      <Notice icon={Prohibit} title="No signal" body="This list loads when you’re back online." />
    )
  ) : list.isError ? (
    <Notice
      icon={Prohibit}
      title={online ? "Couldn't load blocked people" : 'No signal'}
      body={
        online ? 'Pull down or tap below to try again.' : 'This list loads when you’re back online.'
      }
      action={online ? { label: 'Try again', onPress: () => list.refetch() } : undefined}
    />
  ) : (
    <Notice icon={Prohibit} title="No blocked people" body="You haven't blocked anyone." />
  );

  return (
    <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: colors.bg }]}>
      <FlatList
        data={people}
        keyExtractor={(person) => person.id}
        renderItem={({ item, index }) => (
          <PersonRow
            person={item}
            first={index === 0}
            last={index === people.length - 1}
            action={
              <Pressable
                onPress={() => confirmUnblock(item)}
                disabled={unblocking !== null}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${item.displayName}`}
                accessibilityState={{ disabled: unblocking !== null }}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor: pressed ? colors.tint2 : 'transparent',
                    borderColor: colors.accent,
                  },
                ]}>
                {unblocking === item.id ? (
                  <ActivityIndicator size="small" color={colors.accentText} />
                ) : (
                  <Text style={styles.label} color="accentText">
                    Unblock
                  </Text>
                )}
              </Pressable>
            }
          />
        )}
        ListHeaderComponent={
          <Text variant="title" style={styles.title}>
            Blocked people
          </Text>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : undefined
        }
        contentContainerStyle={styles.list}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl
            refreshing={list.isRefetching && !list.isFetchingNextPage}
            onRefresh={() => void list.refetch()}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surface}
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  list: {
    paddingBottom: 24,
  },
  title: {
    paddingHorizontal: 22,
    paddingTop: 4,
    paddingBottom: 16,
  },
  spinner: {
    marginVertical: 24,
  },
  // The same pill as Follow.
  pill: {
    minWidth: 96,
    height: 34,
    paddingHorizontal: 16,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.sans[500],
    fontSize: 13,
  },
});
