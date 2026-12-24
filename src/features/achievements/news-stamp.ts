import type { Units } from '@/db/settings';

import type { BadgeNews } from './badge-news';
import { badgeStamp, type StampItem, unlockStamp } from './stamp-format';
import { stampKind } from './stamp-shapes';

type Badge = Parameters<typeof badgeStamp>[0] & { xp: number };
type Unlock = Parameters<typeof unlockStamp>[0];
type Track = {
  code: string;
  name: string;
  metric: NonNullable<NonNullable<Parameters<typeof unlockStamp>[2]>['tracks']>[number]['metric'];
  current: { step: number; xp: number } | null;
};

/**
 * The stamp the banner and pop-up show for a piece of news, and its bonus xp.
 * The badge list and latest unlocks fill in the trail and the day; until they
 * load, the stamp is drawn from what the notification itself says.
 */
export function newsStamp(
  news: BadgeNews,
  units: Units,
  lists: { badges?: readonly Badge[]; tracks?: readonly Track[]; recent?: readonly Unlock[] },
): { stamp: StampItem; xp: number | undefined } {
  const empty = {
    unlockedAt: new Date().toISOString(),
    hikeId: null,
    trail: null,
    left: '',
    about: '',
  };
  if (news.kind === 'badge') {
    const badge = lists.badges?.find((b) => b.code === news.code);
    // The list may still be the one from before this was unlocked.
    if (badge?.unlockedAt) return { stamp: badgeStamp(badge, units), xp: badge.xp };
    return {
      stamp: {
        ...empty,
        key: news.code,
        kind: stampKind(news.code, badge?.type),
        code: news.code,
        // "New stamp: Mount Ulap": the stamp itself takes only the name.
        name: badge?.name ?? news.title.replace(/^New stamp: /, ''),
      },
      xp: badge?.xp,
    };
  }
  const track = lists.tracks?.find((t) => t.code === news.code);
  const unlock = lists.recent?.find((u) => u.code === news.code && u.step?.step === news.step);
  const xp = track?.current?.step === news.step ? track.current.xp : undefined;
  if (unlock) return { stamp: unlockStamp(unlock, units, { tracks: lists.tracks }), xp };
  const code = `${news.code}:${news.step}`;
  return {
    stamp: { ...empty, key: code, kind: 'track', code, name: track?.name ?? news.title },
    xp,
  };
}
