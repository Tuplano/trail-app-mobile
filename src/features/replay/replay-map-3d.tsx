'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import { type DOMImperativeFactory, type DOMProps, useDOMImperativeHandle } from 'expo/dom';
import { type Ref, useEffect, useRef } from 'react';

import { canDraw3D } from './map-mountains';
import type { View } from './replay-camera';
import type { ReplayColors } from './replay-colors';
import { type Scene, startScene } from './replay-scene';
import type { Replay } from './timeline';

export interface ReplayMap3DRef extends DOMImperativeFactory {
  /** Plays from `at`, or stands still there. */
  sync: (playing: unknown, at: unknown) => void;
}

/**
 * The 3D replay's web page. Expo bundles it, MapLibre GL JS included, into
 * the app, and shows it in a web view. It gets the route, its numbers and the
 * colours; never an account, a token or the API's address. It only draws:
 * everything to tap lies over it in the app.
 */
export default function ReplayMap3D({
  ref,
  replay,
  colors,
  view,
  turning,
  onReady,
  onHeights,
  onFail,
}: {
  ref: Ref<ReplayMap3DRef>;
  dom?: DOMProps;
  replay: Replay;
  colors: ReplayColors;
  view: View;
  turning: boolean;
  onReady: () => Promise<void>;
  onHeights: (profile: number[]) => Promise<void>;
  onFail: (why: string) => Promise<void>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);

  useDOMImperativeHandle(
    ref,
    () => ({ sync: (playing, at) => scene.current?.sync({ playing: playing === true, at: Number(at) }) }),
    [],
  );

  // Once: the app sends the same props again with every change, and starting
  // over would load the whole map again.
  useEffect(() => {
    const fail = (why: string) => void onFail(why);
    if (!canDraw3D()) {
      fail('No WebGL 2');
      return;
    }
    try {
      scene.current = startScene({
        container: box.current!,
        dot: dot.current!,
        replay,
        colors,
        view,
        turning,
        onReady: () => void onReady(),
        onHeights: (profile) => void onHeights(profile),
        onFail: fail,
      });
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
    return () => {
      scene.current?.remove();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: colors.background }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      <div
        ref={dot}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 16,
          height: 16,
          borderRadius: '50%',
          border: `4px solid ${colors.walked}`,
          background: colors.dot,
          opacity: 0,
        }}
      />
    </div>
  );
}
