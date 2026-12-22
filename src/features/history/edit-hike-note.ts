import type { HikeVisibility } from '@/db/hikes';

/** The lines under "Who can see this" when editing a hike: only what is true for this one. */
export function editHikeNote(facts: {
  /** It has a post, on the server or still waiting to upload. */
  shared: boolean;
  /** Who can see it as saved, before this edit. */
  saved: HikeVisibility;
  /** Null until first checked: then it's treated as online. */
  online: boolean | null;
}): string {
  const { shared, saved, online } = facts;
  const parts = [
    shared
      ? '“Only me” also hides its post from everyone else.'
      : "It isn't in the feed until you share it.",
  ];
  if (online === false) {
    parts.push('No signal: the change is saved on this phone and sent once you are back online.');
    if (saved !== 'private') parts.push('Until then others may still see it as it was.');
  }
  return parts.join(' ');
}
