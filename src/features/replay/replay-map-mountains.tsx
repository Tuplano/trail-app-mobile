import { useEffect, useRef } from 'react';

import { type PlayClock, progressAt } from './play-clock';
import type { View } from './replay-camera';
import { replayColors, replayPalette } from './replay-colors';
import ReplayMap3D, { type ReplayMap3DRef } from './replay-map-3d';
import { isReplayPage } from './replay-page';
import type { Replay } from './timeline';

/**
 * The app's side of the 3D replay: the web view with the page in
 * replay-map-3d.tsx. It tells the page when to play and from where. Each
 * mount is a new page with its own connection to it.
 */
export function ReplayMapMountains({
  replay,
  clock,
  ready,
  view,
  turning,
  onReady,
  onHeights,
  onFail,
}: {
  replay: Replay;
  clock: PlayClock;
  ready: boolean;
  view: View;
  turning: boolean;
  onReady: () => Promise<void>;
  onHeights: (profile: number[]) => Promise<void>;
  onFail: (why: string) => Promise<void>;
}) {
  const page = useRef<ReplayMap3DRef>(null);

  useEffect(() => {
    if (ready) page.current?.sync(clock.playing, progressAt(clock, performance.now()));
  }, [clock, ready]);

  return (
    <ReplayMap3D
      ref={page}
      dom={{
        // This web view, unlike Expo's own, can be told what it may open and
        // says when its page crashed.
        useExpoDOMWebView: false,
        style: { flex: 1, backgroundColor: replayPalette.bg },
        scrollEnabled: false,
        overScrollMode: 'never',
        setSupportMultipleWindows: false,
        thirdPartyCookiesEnabled: false,
        onShouldStartLoadWithRequest: ({ url }) => isReplayPage(url),
        onError: () => void onFail('The page did not load'),
        onRenderProcessGone: () => void onFail('The page crashed'),
        onContentProcessDidTerminate: () => void onFail('The page crashed'),
      }}
      replay={replay}
      colors={replayColors}
      view={view}
      turning={turning}
      onReady={onReady}
      onHeights={onHeights}
      onFail={onFail}
    />
  );
}
