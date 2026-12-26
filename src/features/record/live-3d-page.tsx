'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';

import type { LngLat } from '@maplibre/maplibre-react-native';
import { type DOMImperativeFactory, type DOMProps, useDOMImperativeHandle } from 'expo/dom';
import { type Ref, useEffect, useRef } from 'react';

import { canDraw3D } from '@/features/replay/map-mountains';

import type { Live3DColors } from './live-3d-colors';
import { type Live3DScene, type Pin, startLive3DScene } from './live-3d-scene';
import type { MapLook, MapTarget } from './map-look';
import type { Ground } from './map-switch';

export interface Live3DPageRef extends DOMImperativeFactory {
  // See Live3DScene for what each does.
  sync: (line: unknown, spot: unknown, pin: unknown) => void;
  recenter: () => void;
  goTo: (target: unknown) => void;
  lookAt: (look: unknown) => void;
}

/**
 * The 3D map's web page, made like the replay's (see replay-map-3d.tsx). It
 * gets the line, the hiker's spot, a searched place and the colours; never an
 * account, a token or the API's address.
 */
export default function Live3DPage({
  ref,
  look,
  spot,
  colors,
  bottomInset,
  still,
  onReady,
  onGround,
  onLook,
  onFail,
}: {
  ref: Ref<Live3DPageRef>;
  dom?: DOMProps;
  look: MapLook;
  spot: LngLat | null;
  colors: Live3DColors;
  bottomInset: number;
  still: boolean;
  onReady: () => Promise<void>;
  onGround: (ground: Ground) => Promise<void>;
  onLook: (look: MapLook) => Promise<void>;
  onFail: (why: string) => Promise<void>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const scene = useRef<Live3DScene | null>(null);

  useDOMImperativeHandle(
    ref,
    () => ({
      sync: (line, to, place) =>
        scene.current?.sync(line as LngLat[], to as LngLat | null, place as Pin | null),
      recenter: () => scene.current?.recenter(),
      goTo: (target) => scene.current?.goTo(target as MapTarget),
      lookAt: (next) => scene.current?.lookAt(next as MapLook),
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
        pin: pin.current!,
        look,
        spot,
        colors,
        bottomInset,
        still,
        onReady: () => void onReady(),
        onGround: (ground) => void onGround(ground),
        onLook: (next) => void onLook(next),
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
      {/* A searched place, as on the flat map: a dot with its name above it. */}
      <div
        ref={pin}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 18,
          height: 18,
          boxSizing: 'border-box',
          borderRadius: '50%',
          border: `3px solid ${colors.background}`,
          background: colors.pin,
          opacity: 0,
          pointerEvents: 'none',
        }}>
        <div
          style={{
            position: 'absolute',
            bottom: 18,
            left: '50%',
            width: 'max-content',
            maxWidth: 180,
            transform: 'translateX(-50%)',
            textAlign: 'center',
            font: '600 14px/18px sans-serif',
            color: colors.text,
            // An edge around the letters, like the names on the map.
            textShadow: `0 0 2px ${colors.background}, 0 0 3px ${colors.background}, 0 0 4px ${colors.background}`,
          }}
        />
      </div>
      {/* As on the flat map: a soft halo under a bright dot. Touches go through to the map. */}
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
