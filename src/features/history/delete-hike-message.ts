import type { Hike } from '@/db/hikes';

import { formatCount } from './hike-summary';

/** More unlocks than this are counted, not named: the question must stay short. */
const MAX_NAMED = 2;

export type DeleteHikeFacts = {
  hike: Pick<Hike, 'syncStatus' | 'visibility'>;
  /** It has a post, on the server or still waiting to upload. */
  shared: boolean;
  /** The server has that post, so others may see it. */
  postOnServer: boolean;
  /** What it earned, if that has loaded. */
  rewards: { xp: number; unlocks: readonly { name: string }[] } | undefined;
  /** Null until first checked: then it's treated as online. */
  online: boolean | null;
};

/** What to ask before deleting a hike: only what is true for this one. */
export function deleteHikeMessage(facts: DeleteHikeFacts): string {
  const { hike, shared, postOnServer, online } = facts;
  const uploaded = hike.syncStatus === 'synced';
  const parts = ["The hike and its route are deleted and can't be brought back."];
  // While it uploads, neither "only on this phone" nor "it earned" is sure.
  if (!uploaded && hike.syncStatus !== 'syncing') parts.push("It's only on this phone.");
  if (postOnServer) {
    parts.push('Its post is deleted too, with the photos, likes and comments.');
  } else if (shared) {
    parts.push("Its post, which isn't uploaded yet, is deleted too.");
  }
  if (uploaded) parts.push(rewardsLine(facts.rewards));
  if (online === false && postOnServer && hike.visibility !== 'private') {
    parts.push('Others may still see it until this phone is back online.');
  }
  return parts.join(' ');
}

/**
 * "May", because the server works everything out again without the hike, and
 * another hike may then earn the same stamp.
 */
function rewardsLine(rewards: DeleteHikeFacts['rewards']): string {
  const earned = [
    ...(rewards && rewards.xp > 0 ? [`${formatCount(rewards.xp)} XP`] : []),
    ...(rewards?.unlocks ?? []).slice(0, MAX_NAMED).map((unlock) => unlock.name),
  ];
  if (earned.length === 0) return 'Your XP and stamps are worked out again without it.';
  const more = (rewards?.unlocks.length ?? 0) - MAX_NAMED;
  if (more > 0) earned.push(`${more} more`);
  const last = earned.pop();
  const list = earned.length > 0 ? `${earned.join(', ')} and ${last}` : last;
  const single = earned.length === 0 && rewards?.xp === 0;
  return `It earned ${list}. You may lose ${single ? 'it' : 'them'}.`;
}
