import { Alert } from 'react-native';

import { getDb } from '@/db/database';
import { getHike } from '@/db/hikes';
import type { PostToDelete } from '@/db/post-deletions';
import { requireSignedInUserId, signedInUserId } from '@/features/auth/auth-store';
import { dropHikeFromPostLists } from '@/features/feed/feed-api';
import { removePost } from '@/sync/remove-post';
import { requestSync } from '@/sync/sync';
import { useSyncStatusStore } from '@/sync/sync-status-store';

import { deletePostMessage, type DeletePostFacts } from './delete-post-message';

/**
 * Deletes one of your own posts: from this phone at once, and from the server
 * now or when the phone is back online. Its hike stays, as "Only me". Throws, with the post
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
/** Posts whose question is about to show, by hike, so tapping twice asks once. */
const asking = new Set<string>();

/** Whether the hike is on this phone too. If that can't be read, the question just says less. */
async function isHikeOnPhone(hikeId: string): Promise<boolean> {
  try {
    return (await getHike(await getDb(), hikeId)) !== null;
  } catch (error) {
    console.warn('Could not look up the hike of a post', error);
    return false;
  }
}

/**
 * "Are you sure", then deletes the post: the same question from the feed and
 * the hike screen. A failure is shown as an alert too, because a post in the
 * feed has no place of its own for an error.
 */
export async function confirmDeletePost(
  post: Omit<PostToDelete, 'shownVisibility'>,
  facts: Pick<DeletePostFacts, 'onServer' | 'visibility'>,
): Promise<void> {
  const remove = async () => {
    if (deleting.has(post.hikeId)) return;
    deleting.add(post.hikeId);
    try {
      await deletePost({ ...post, shownVisibility: facts.visibility });
    } catch (error) {
      console.warn('Could not delete the post', error);
      Alert.alert("Couldn't delete this post", 'Please try again.');
    } finally {
      deleting.delete(post.hikeId);
    }
  };
  if (asking.has(post.hikeId)) return;
  asking.add(post.hikeId);
  const hikeOnPhone = await isHikeOnPhone(post.hikeId);
  asking.delete(post.hikeId);
  const { online } = useSyncStatusStore.getState();
  Alert.alert('Delete this post?', deletePostMessage({ ...facts, hikeOnPhone, online }), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void remove() },
  ]);
}
