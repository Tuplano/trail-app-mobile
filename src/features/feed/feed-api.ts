import { type QueryFilters, useInfiniteQuery, useMutation } from '@tanstack/react-query';

import { api } from '@/api/client';
import { goneMessage, toApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { signedInUserId } from '@/features/auth/auth-store';

import {
  type CommentPage,
  type Comments,
  type Feed,
  type FeedComment,
  type FeedPage,
  hasComment,
  hasProcessingPhotos,
  withHikeEdit,
  withLike,
  withOneCommentLess,
  withOneMoreComment,
  withoutComment,
  withoutHike,
} from './feed-cache';

export const FEED_QUERY_KEY = ['feed'] as const;
/** Someone's posts, for their profile: the same shape as the feed. */
export const userPostsKey = (userId: string) => ['user-posts', userId] as const;

/** Every list of posts on screen (the feed, profiles), so a like shows in all of them. */
export const POST_LISTS: QueryFilters = {
  predicate: (query) => query.queryKey[0] === 'feed' || query.queryKey[0] === 'user-posts',
};
export const commentsKey = (postId: string) => ['comments', postId] as const;

/**
 * Takes a hike's post, deleted with it or by itself, out of every list in memory, so it doesn't
 * linger offline. The lists reload once the server has deleted it.
 */
export function dropHikeFromPostLists(hikeId: string): void {
  queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
    feed ? withoutHike(feed, hikeId) : feed,
  );
}

/** Shows a hike's new name and audience on its post in every list in memory. */
export function showHikeEditInPostLists(
  hikeId: string,
  edit: Parameters<typeof withHikeEdit>[2],
): void {
  queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
    feed ? withHikeEdit(feed, hikeId, edit) : feed,
  );
}

/**
 * The feed (your posts and those of people you follow, newest first), a
 * page at a time: the screen asks for the next page near the bottom.
 */
export function useFeed() {
  return useInfiniteQuery({
    queryKey: FEED_QUERY_KEY,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<FeedPage> => {
      const { data, error, response } = await api.GET('/api/v1/feed', {
        params: { query: pageParam ? { cursor: pageParam } : {} },
      });
      if (!data) throw toApiError(error, response);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor,
    // A photo being resized shows as "processing": look again until it's ready.
    refetchInterval: (query) => (hasProcessingPhotos(query.state.data) ? 5000 : false),
  });
}

/**
 * Likes or unlikes a post. The heart changes at once; if the request fails
 * it goes back, and on success it shows the server's count. Unless the person
 * signed out meanwhile: the lists are the next account's then, and putting the
 * old ones back would show them someone else's feed. A post that turns out to
 * be gone (deleted, or behind a block) makes the lists load again without it.
 */
export function useToggleLike() {
  return useMutation({
    mutationFn: async ({ postId, like }: { postId: string; like: boolean }) => {
      const params = { path: { id: postId } };
      const { data, error, response } = like
        ? await api.PUT('/api/v1/posts/{id}/like', { params })
        : await api.DELETE('/api/v1/posts/{id}/like', { params });
      if (!data) throw toApiError(error, response);
      return data;
    },
    onMutate: async ({ postId, like }) => {
      const account = signedInUserId();
      // A refetch landing now would overwrite the guess with old numbers.
      await queryClient.cancelQueries(POST_LISTS);
      const before = queryClient.getQueriesData<Feed>(POST_LISTS);
      queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
        feed ? withLike(feed, postId, like) : feed,
      );
      return { before, account };
    },
    onError: (error, _vars, context) => {
      if (!context || context.account !== signedInUserId()) return;
      for (const [key, data] of context.before) queryClient.setQueryData(key, data);
      // Not awaited: whoever shows the error shouldn't wait for the lists.
      if (goneMessage(error)) void queryClient.invalidateQueries(POST_LISTS);
    },
    onSuccess: (state, { postId }, { account }) => {
      if (account !== signedInUserId()) return;
      queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
        feed ? withLike(feed, postId, state.liked, state.likeCount) : feed,
      );
    },
  });
}

/** A post's comments, oldest first, a page at a time. Only fetched while `enabled`. */
export function useComments(postId: string | null) {
  return useInfiniteQuery({
    queryKey: commentsKey(postId ?? ''),
    enabled: postId !== null,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<CommentPage> => {
      const { data, error, response } = await api.GET('/api/v1/posts/{id}/comments', {
        params: { path: { id: postId! }, query: pageParam ? { cursor: pageParam } : {} },
      });
      if (!data) throw toApiError(error, response);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/**
 * Adds a comment, then shows it at the end of the list and counts it on the
 * post. The id is made on the phone: sending the same comment again (after a
 * timeout) with the same id doesn't post it twice. A post that turns out to be
 * gone makes the lists load again without it. Nothing changes when the person
 * signed out meanwhile: the lists are the next account's then.
 */
export function useAddComment(postId: string | null) {
  return useMutation({
    mutationFn: async (comment: { id: string; body: string }): Promise<FeedComment> => {
      const { data, error, response } = await api.POST('/api/v1/posts/{id}/comments', {
        params: { path: { id: postId! } },
        body: comment,
      });
      if (!data) throw toApiError(error, response);
      return data;
    },
    onMutate: () => ({ account: signedInUserId() }),
    onError: (error, _comment, context) => {
      if (!context || context.account !== signedInUserId()) return;
      if (goneMessage(error)) void queryClient.invalidateQueries(POST_LISTS);
    },
    onSuccess: async (_comment, _vars, { account }) => {
      if (!postId || account !== signedInUserId()) return;
      queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
        feed ? withOneMoreComment(feed, postId) : feed,
      );
      // The new comment is last; reloading the pages puts it where the server has it.
      await queryClient.invalidateQueries({ queryKey: commentsKey(postId) });
    },
  });
}

/**
 * Deletes a comment on the server. False when it was already gone
 * (COMMENT_NOT_FOUND), which is just as good.
 */
async function deleteComment(commentId: string): Promise<boolean> {
  const { error, response } = await api.DELETE('/api/v1/comments/{id}', {
    params: { path: { id: commentId } },
  });
  if (response.ok) return true;
  const problem = toApiError(error, response);
  if (problem.code === 'COMMENT_NOT_FOUND') return false;
  throw problem;
}

/**
 * Takes a deleted comment out of the loaded list and off the post's count.
 * Only a comment that is still in the list lowers the count, so hearing twice
 * that it's gone doesn't count twice.
 */
function dropComment(postId: string, commentId: string): void {
  const key = commentsKey(postId);
  const loaded = queryClient.getQueryData<Comments>(key);
  if (!loaded || !hasComment(loaded, commentId)) return;
  queryClient.setQueryData(key, withoutComment(loaded, commentId));
  queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
    feed ? withOneCommentLess(feed, postId) : feed,
  );
}

/**
 * Deletes a comment, then takes it off the screen. Unless the person signed
 * out meanwhile: the lists are the next account's then.
 */
export function useDeleteComment(postId: string) {
  return useMutation(deleteCommentMutation(postId));
}

/** Apart from the hook, so tests can run it without a screen. */
export function deleteCommentMutation(postId: string) {
  return {
    mutationFn: deleteComment,
    onMutate: () => ({ account: signedInUserId() }),
    onSuccess: async (
      deletedNow: boolean,
      commentId: string,
      { account }: { account: string | null },
    ) => {
      if (account !== signedInUserId()) return;
      dropComment(postId, commentId);
      // A list still on its way from before would bring the comment back.
      await queryClient.invalidateQueries({ queryKey: commentsKey(postId) });
      // Gone earlier: the count may have been right already, so ask for it.
      if (!deletedNow) await queryClient.invalidateQueries(POST_LISTS);
    },
  };
}
