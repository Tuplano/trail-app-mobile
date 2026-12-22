import type { HikeVisibility } from '@/db/hikes';

export type DeletePostFacts = {
  /** The server has the post, so others may see it. */
  onServer: boolean;
  /** The hike is on this phone too: only then does deleting its post make it "Only me". */
  hikeOnPhone: boolean;
  visibility: HikeVisibility;
  /** Null until first checked: then it's treated as online. */
  online: boolean | null;
};

/** What to ask before deleting a post: only what is true for this one. */
export function deletePostMessage(facts: DeletePostFacts): string {
  const { onServer, hikeOnPhone, visibility, online } = facts;
  const parts = [
    onServer
      ? "The post is deleted with its photos, likes and comments, and can't be brought back."
      : "The post, which isn't uploaded yet, is deleted with its photos and can't be brought back.",
    hikeOnPhone && visibility !== 'private'
      ? 'The hike stays in History and becomes “Only me”. You can share it again and choose who sees it.'
      : 'The hike stays in History, and you can share it again.',
  ];
  if (online === false && onServer && visibility !== 'private') {
    parts.push('Others may still see it until this phone is back online.');
  }
  return parts.join(' ');
}
