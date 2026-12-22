import { Alert } from 'react-native';

import { getDb } from '@/db/database';
import type { PostToDelete } from '@/db/post-deletions';
import { requireSignedInUserId, signedInUserId } from '@/features/auth/auth-store';
import { dropHikeFromPostLists } from '@/features/feed/feed-api';
import { removePost } from '@/sync/remove-post';
import { requestSync } from '@/sync/sync';
import { useSyncStatusStore } from '@/sync/sync-status-store';

import { deletePostMessage, type DeletePostFacts } from './delete-post-message';

/**
 * Deletes one of your own posts: from this phone at once, and from the server
 * now or when the phone is back online. Its hike stays. Throws, with the post
 * still there, if it couldn't be deleted.
 */
export async function deletePost(post: PostToDelete): Promise<void> {
  const userId = requireSignedInUserId();
  if (!(await removePost(await getDb(), userId, post))) {
    throw new Error(`No post of hike ${post.hikeId} to delete`);
  }
  // Signed out meanwhile: what's in memory is the next account's.
  if (signedInUserId() !== userId) return;
  // It would otherwise stay in the feed until the next reload.
  dropHikeFromPostLists(post.hikeId);
  useSyncStatusStore.getState().noteLocalChange();
  void requestSync();
}

/** Posts being deleted right now, by hike, so confirming twice deletes once. */
const deleting = new Set<string>();

/**
 * "Are you sure", then deletes the post: the same question from the feed and
 * the hike screen. A failure is shown as an alert too, because a post in the
 * feed has no place of its own for an error.
 */
export function confirmDeletePost(post: PostToDelete, facts: Omit<DeletePostFacts, 'online'>): void {
  const remove = async () => {
    if (deleting.has(post.hikeId)) return;
    deleting.add(post.hikeId);
    try {
      await deletePost(post);
    } catch (error) {
      console.warn('Could not delete the post', error);
      Alert.alert("Couldn't delete this post", 'Please try again.');
    } finally {
      deleting.delete(post.hikeId);
    }
  };
  const { online } = useSyncStatusStore.getState();
  Alert.alert('Delete this post?', deletePostMessage({ ...facts, online }), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void remove() },
  ]);
}
