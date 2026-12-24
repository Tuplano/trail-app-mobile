import { router } from 'expo-router';
import { useEffect } from 'react';

import { useUnits } from '@/features/settings/settings-store';

import { useMyBadges } from './achievements-api';
import { BadgeBanner } from './badge-banner';
import type { BadgeNews } from './badge-news';
import { checkBadgeNews, markBadgeNewsRead } from './badge-news-check';
import { useBadgeNewsStore } from './badge-news-store';
import { BadgeUnlockedModal } from './badge-unlocked-modal';
import { watchForBadges } from './badge-watch';
import { newsStamp } from './news-stamp';
import { useMyProgress } from './progress-api';

/** How long the banner stays before giving way to the next one, as in the design. */
const BANNER_MS = 7000;

function check() {
  checkBadgeNews().catch(() => {}); // offline: the next check will find it
}

/**
 * Celebrates badges and new track stops as they unlock (tasks #44, 45.2): looks for new ones on launch,
 * when the app comes to the front and after a hike uploads, then shows the
 * banner and, when it's tapped, the pop-up. A badge push tapped while the
 * app was closed opens the pop-up directly (see usePushNotifications).
 *
 * Sits over every signed-in screen, in the root layout.
 */
export function BadgeUnlocks() {
  const banner = useBadgeNewsStore((s) => (s.open ? null : (s.waiting[0] ?? null)));
  const open = useBadgeNewsStore((s) => s.open);
  const badges = useMyBadges();
  const progress = useMyProgress();

  const units = useUnits();
  const show = (news: BadgeNews) =>
    newsStamp(news, units, {
      badges: badges.data,
      tracks: progress.data?.tracks,
      recent: progress.data?.recent,
    });
  const shown = open ? show(open) : null;

  useEffect(() => {
    const stop = watchForBadges(check);
    return () => {
      stop();
      // Unmounted on sign out: the next person starts with nothing queued.
      useBadgeNewsStore.getState().reset();
    };
  }, []);

  // Once a banner shows, the unlock counts as seen: mark it read, so it's
  // never announced twice. Then give it a few seconds before the next.
  const bannerId = banner?.notificationId;
  useEffect(() => {
    if (!bannerId) return;
    markBadgeNewsRead(bannerId);
    const timer = setTimeout(() => useBadgeNewsStore.getState().dismissBanner(), BANNER_MS);
    return () => clearTimeout(timer);
  }, [bannerId]);

  const close = () => useBadgeNewsStore.getState().close();

  return (
    <>
      {banner ? (
        <BadgeBanner
          key={banner.notificationId}
          news={banner}
          stamp={show(banner).stamp}
          onPress={() => useBadgeNewsStore.getState().openBanner()}
        />
      ) : null}
      <BadgeUnlockedModal
        news={open}
        stamp={shown?.stamp ?? null}
        xp={shown?.xp}
        onClose={close}
        onView={() => {
          const viewed = open;
          close();
          if (viewed?.kind === 'rank') {
            router.navigate({ pathname: '/achievements/[track]', params: { track: viewed.code } });
          } else {
            router.navigate('/achievements');
          }
        }}
      />
    </>
  );
}
