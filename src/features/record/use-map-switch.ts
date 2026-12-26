import { useIsFocused } from 'expo-router';
import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

import { LOAD_TIMEOUT_MS } from '@/features/replay/replay-mode';

import { type Ground, mapNote, type MapLayer, nextMaps, openMaps } from './map-switch';

/** The flat map is quick. If it isn't (e.g. without signal), better show what there is of it. */
const FLAT_WAIT_MS = 2000;

const NOTE_MS = 6000;

export type MapSwitchControls = {
  layers: readonly MapLayer[];
  /** Whether 3D is chosen; it may still be loading. */
  in3D: boolean;
  /** How high the land is where the hiker is, in meters; null in 2D and while unknown. */
  heightM: number | null;
  note: string | null;
  toggle: () => void;
  drawn: (id: number) => void;
  failed: (id: number, why: string) => void;
  saidGround: (id: number, ground: Ground) => void;
};

/**
 * The 2D/3D switch of a screen with a SwitchMap, see map-switch.ts for the
 * rules. The choice is kept while `shown` is false, and goes back to 2D when
 * `allow3D` turns false.
 */
export function useMapSwitch({
  shown,
  allow3D,
  online,
}: {
  shown: boolean;
  allow3D: boolean;
  online: boolean | null;
}): MapSwitchControls {
  const focused = useIsFocused();
  const [maps, send] = useReducer(
    nextMaps,
    { shown, focused, background: AppState.currentState === 'background' },
    openMaps,
  );

  useEffect(() => {
    send({ type: 'where', where: { shown, focused }, online });
  }, [shown, focused, online]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      // Not on 'inactive', which is only a glance at the notifications.
      if (state !== 'background' && state !== 'active') return;
      send({ type: 'where', where: { background: state === 'background' }, online });
    });
    return () => subscription.remove();
  }, [online]);

  useEffect(() => {
    if (!allow3D) send({ type: 'only-2d' });
  }, [allow3D]);

  const behind = maps.layers.length > 1 ? maps.layers[0] : null;
  const waitMs = behind?.kind === '3d' ? LOAD_TIMEOUT_MS : FLAT_WAIT_MS;
  const waitingFor = behind?.id ?? null;
  useEffect(() => {
    if (waitingFor === null) return;
    const timer = setTimeout(() => send({ type: 'late', id: waitingFor }), waitMs);
    return () => clearTimeout(timer);
  }, [waitingFor, waitMs]);

  useEffect(() => {
    if (maps.note === null) return;
    const timer = setTimeout(() => send({ type: 'note-over' }), NOTE_MS);
    return () => clearTimeout(timer);
  }, [maps.note]);

  return {
    layers: maps.layers,
    in3D: maps.want === '3d',
    heightM: maps.ground?.heightM ?? null,
    note: mapNote(maps),
    toggle: () => send({ type: 'tap', online }),
    drawn: (id) => send({ type: 'drawn', id }),
    failed: (id, why) => {
      console.warn('The 3D map stopped', why);
      send({ type: 'failed', id });
    },
    saidGround: (id, ground) => send({ type: 'ground', id, ground }),
  };
}
