'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import type { LngLat } from '@maplibre/maplibre-react-native';
import { type DOMImperativeFactory, type DOMProps, useDOMImperativeHandle } from 'expo/dom';
import { type Ref, useEffect, useRef } from 'react';

import { canDraw3D } from '@/features/replay/map-mountains';

import type { Live3DColors } from './live-3d-colors';
import { type Live3DScene, startLive3DScene } from './live-3d-scene';

export interface Live3DPageRef extends DOMImperativeFactory {
  /** The hike's line so far, and where the hiker is. */
  sync: (line: unknown, spot: unknown) => void;
  /** Back to the hiker, and following them again. */
  recenter: () => void;
}

/**
 * The 3D view's web page, made like the replay's (see replay-map-3d.tsx). It
 * gets the line, the hiker's spot and the colours; never an account, a token
 * or the API's address.
 */
export default function Live3DPage({
  ref,
  spot,
  colors,
  covered,
  still,
  onReady,
  onGround,
  onFollowing,
  onFail,
}: {
  ref: Ref<Live3DPageRef>;
  dom?: DOMProps;
  spot: LngLat;
  colors: Live3DColors;
  covered: { top: number; bottom: number };
  still: boolean;
  onReady: () => Promise<void>;
  onGround: (heightM: number | null, mountains: boolean) => Promise<void>;
  onFollowing: (following: boolean) => Promise<void>;
  onFail: (why: string) => Promise<void>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const scene = useRef<Live3DScene | null>(null);

  useDOMImperativeHandle(
    ref,
    () => ({
      sync: (line, to) => scene.current?.sync(line as LngLat[], to as LngLat),
      recenter: () => scene.current?.recenter(),
    }),
    [],
  );

  // Once: starting over would load the whole map again. What changes later
  // comes in through `sync`.
  useEffect(() => {
    const fail = (why: string) => void onFail(why);
    if (!canDraw3D()) {
      fail('No WebGL 2');
      return;
    }
    try {
      scene.current = startLive3DScene({
        container: box.current!,
        dot: dot.current!,
        spot,
        colors,
        covered,
        still,
        onReady: () => void onReady(),
        onGround: (heightM, mountains) => void onGround(heightM, mountains),
        onFollowing: (following) => void onFollowing(following),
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
      {/* As on Record's map: a soft halo under a bright dot. Touches go through to the map. */}
      <div
        ref={dot}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 28,
          height: 28,
          opacity: 0,
          pointerEvents: 'none',
        }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background: colors.casing,
            opacity: 0.28,
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 6,
            borderRadius: '50%',
            border: `2px solid ${colors.text}`,
            background: colors.dot,
          }}
        />
      </div>
    </div>
  );
}
