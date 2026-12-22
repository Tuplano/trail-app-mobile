import type { HikeVisibility } from '@/db/hikes';

export type DeletePostFacts = {
  /** The server has the post, so others may see it. */
  onServer: boolean;
  visibility: HikeVisibility;
  /** Null until first checked: then it's treated as online. */
  online: boolean | null;
};

/** What to ask before deleting a post: only what is true for this one. */
export function deletePostMessage({ onServer, visibility, online }: DeletePostFacts): string {
  const parts = [
    onServer
      ? "The post is deleted with its photos, likes and comments, and can't be brought back."
      : "The post, which isn't uploaded yet, is deleted with its photos and can't be brought back.",
    'The hike stays in History, and you can share it again.',
  ];
  if (online === false && onServer && visibility !== 'private') {
    parts.push('Others may still see it until this phone is back online.');
  }
  return parts.join(' ');
}
