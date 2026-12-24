import { router } from 'expo-router';
import { useMemo } from 'react';
import { Alert } from 'react-native';

import { goneMessage } from '@/api/errors';
import { useAuthStore } from '@/features/auth/auth-store';
import { hikeTitle } from '@/features/history/hike-summary';
import type { ModerationTarget } from '@/features/moderation/moderation-rules';
import { openProfile } from '@/features/people/open-profile';
import { confirmDeletePost } from '@/features/posts/delete-post';
import { hasRoute, piecesOf } from '@/features/replay/route-pieces';
import { useUnits } from '@/features/settings/settings-store';

import type { CommentsFor } from './comments-sheet';
import { useToggleLike } from './feed-api';
import type { FeedPost } from './feed-cache';
import { feedStats, formatTimeAgo } from './feed-format';
import { PostCard } from './post-card';

/**
 * A post from the server as a card: in the feed and on someone's profile.
 * The route picture plays the hike back, the heart likes the post, the speech
 * bubble opens its comments, and the author's name opens their profile (yours
 * opens the Profile tab). Your own posts have a "⋯" to delete them, other
 * people's to report or block.
 */
export function FeedPostCard({
  post,
  loadedAt,
  onOpenComments,
  onMore,
  linkAuthor = true,
}: {
  post: FeedPost;
  /** When the list was loaded: "3h ago" counts from it, so it doesn't change on every render. */
  loadedAt: number;
  onOpenComments: (post: CommentsFor) => void;
  /** The "⋯" on someone else's post. */
  onMore: (target: ModerationTarget) => void;
  /** Off on the author's own profile, where the link would open the same page again. */
  linkAuthor?: boolean;
}) {
  const like = useToggleLike();
  const myId = useAuthStore((s) => s.user?.id);
  const units = useUnits();
  const title = hikeTitle({
    title: post.hike.title,
    startedAt: Date.parse(post.hike.startedAt),
  });

  const pieces = useMemo(() => piecesOf(post.route), [post.route]);

  return (
    <PostCard
      postId={post.id}
      author={{
        name: post.author.displayName,
        avatarUrl: post.author.avatarUrl,
      }}
      subtitle={`${title} · ${formatTimeAgo(Date.parse(post.createdAt), loadedAt)}`}
      photos={[...post.photos]
        .sort((a, b) => a.position - b.position)
        .map((photo) => ({
          key: photo.id,
          uri: photo.status === 'ready' ? (photo.fullUrl ?? photo.thumbUrl) : null,
        }))}
      stats={feedStats(post.hike, units)}
      caption={post.caption}
      route={
        hasRoute(pieces)
          ? {
              pieces,
              hike: title,
              onPlay: () =>
                router.push({ pathname: '/replay/[hikeId]', params: { hikeId: post.hike.id } }),
            }
          : null
      }
      likes={{
        count: post.likeCount,
        liked: post.likedByMe,
        onPress: () =>
          like.mutate(
            { postId: post.id, like: !post.likedByMe },
            {
              // Any other failure just puts the heart back.
              onError: (error) => {
                const gone = goneMessage(error);
                if (gone) Alert.alert("Couldn't like this post", gone);
              },
            },
          ),
      }}
      comments={{
        count: post.commentCount,
        onPress: () =>
          onOpenComments({
            postId: post.id,
            authorId: post.author.id,
            count: post.commentCount,
            author: post.author.displayName,
            hike: title,
          }),
      }}
      onAuthorPress={linkAuthor ? () => openProfile(post.author.id, myId) : undefined}
      onDelete={
        myId !== undefined && post.author.id === myId
          ? () =>
              void confirmDeletePost(
                { postId: post.id, hikeId: post.hike.id },
                { onServer: true, visibility: post.hike.visibility },
              )
          : undefined
      }
      onMore={
        myId !== undefined && post.author.id !== myId
          ? () =>
              onMore({
                kind: 'post',
                id: post.id,
                person: { id: post.author.id, name: post.author.displayName },
              })
          : undefined
      }
    />
  );
}
