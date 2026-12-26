/** The flat map is the native one; the 3D map is a web page (see live-3d-map.tsx). */
export type MapKind = '2d' | '3d';

/** One map on the screen. Each new one gets a new number, and is built from scratch. */
export type MapLayer = { id: number; kind: MapKind };

/** What the 3D map says about the ground where the hiker is. */
export type Ground = {
  heightM: number | null;
  /** False when the mountains couldn't load. */
  mountains: boolean;
};

/** Who can see the maps. */
type Where = {
  /** The screen has room for this map now (Record hides it for its stats layout). */
  shown: boolean;
  /** The screen is the one in front. */
  focused: boolean;
  /** The app is in the background. */
  background: boolean;
};

/** The maps of a screen that switches between 2D and 3D in place. */
export type MapSwitch = Where & {
  /** What was chosen. */
  want: MapKind;
  /**
   * From back to front: only the last one is seen. A new map loads behind the
   * one that shows, which goes away once the new one is drawn. So there is no
   * blank moment, and two maps run only while switching.
   */
  layers: readonly MapLayer[];
  lastId: number;
  ground: Ground | null;
  /** The note that 3D isn't possible now: a new number each time, or null. */
  note: number | null;
};

export type MapSwitchEvent =
  /** The 2D/3D button. `online` is null until first checked. */
  | { type: 'tap'; online: boolean | null }
  /** A map has drawn its first view. */
  | { type: 'drawn'; id: number }
  /** A 3D page reported an error, crashed, or this phone can't draw 3D. */
  | { type: 'failed'; id: number }
  /** A map has had long enough to draw its first view. */
  | { type: 'late'; id: number }
  | { type: 'ground'; id: number; ground: Ground }
  | { type: 'where'; where: Partial<Where>; online: boolean | null }
  /** 3D isn't offered any more, e.g. after Finish. */
  | { type: 'only-2d' }
  | { type: 'note-over' };

export function openMaps(where: Where): MapSwitch {
  const none = { ...where, want: '2d', layers: [], lastId: 0, ground: null, note: null } as const;
  return isOpen(none) ? addBehind(none, '2d') : none;
}

const isOpen = ({ shown, focused, background }: Where) => shown && focused && !background;

const addBehind = (maps: MapSwitch, kind: MapKind): MapSwitch => ({
  ...maps,
  lastId: maps.lastId + 1,
  layers: [{ id: maps.lastId + 1, kind }, ...maps.layers],
});

/** Takes the 3D page down at once. */
const dropPage = (maps: MapSwitch): MapSwitch => ({
  ...maps,
  layers: maps.layers.filter((layer) => layer.kind === '2d'),
  ground: null,
});

/** Makes sure there is a flat map, unless nobody would see it. */
const needFlat = (maps: MapSwitch) =>
  maps.layers.length > 0 || !isOpen(maps) ? maps : addBehind(maps, '2d');

const say = (maps: MapSwitch): MapSwitch => ({
  ...maps,
  lastId: maps.lastId + 1,
  note: maps.lastId + 1,
});

/** 3D was asked for: loads it behind the flat map, or says that it can't without internet. */
function start3D(maps: MapSwitch, online: boolean | null): MapSwitch {
  if (online === false) return say({ ...maps, want: '2d' });
  return addBehind({ ...maps, want: '3d', note: null }, '3d');
}

/**
 * What happens to the maps. The rule that matters most: there is no 3D page
 * unless someone can see it. It uses much memory, and an iPhone closes apps
 * that do so in the background, which would stop a recording.
 */
export function nextMaps(maps: MapSwitch, event: MapSwitchEvent): MapSwitch {
  const front = maps.layers.at(-1);
  const behind = maps.layers.length > 1 ? maps.layers[0] : null;

  switch (event.type) {
    case 'tap':
      if (!front) return maps;
      if (maps.want === '3d') {
        const flat: MapSwitch = { ...maps, want: '2d', note: null };
        // Still loading: it isn't wanted any more.
        return front.kind === '2d' ? dropPage(flat) : addBehind(flat, '2d');
      }
      // Changed their mind while the flat map loads: the page is still there.
      if (front.kind === '3d') return { ...maps, want: '3d', layers: [front], note: null };
      return start3D(maps, event.online);

    case 'drawn':
      // Late news from a map that is gone, or that shows already, changes nothing.
      if (behind?.id !== event.id) return maps;
      return behind.kind === '2d' ? dropPage(maps) : { ...maps, layers: [behind] };

    case 'failed': {
      if (!maps.layers.some(({ id, kind }) => id === event.id && kind === '3d')) return maps;
      const flat = needFlat(dropPage(maps));
      return maps.want === '3d' ? say({ ...flat, want: '2d' }) : flat;
    }

    case 'late':
      if (behind?.id !== event.id) return maps;
      return nextMaps(maps, { type: behind.kind === '3d' ? 'failed' : 'drawn', id: event.id });

    case 'ground':
      return maps.layers.some(({ id }) => id === event.id)
        ? { ...maps, ground: event.ground }
        : maps;

    case 'where': {
      const next: MapSwitch = { ...maps, ...event.where };
      // Without room the maps are gone, and start afresh later.
      if (!next.shown) return { ...next, layers: [], ground: null, note: null };
      if (!isOpen(next)) return dropPage(next);
      if (isOpen(maps)) return next;
      // Back: the flat map first, then 3D again if that was chosen.
      const flat = needFlat(next);
      return next.want === '3d' ? start3D(flat, event.online) : flat;
    }

    case 'only-2d':
      return needFlat({ ...dropPage(maps), want: '2d', note: null });

    case 'note-over':
      return { ...maps, note: null };
  }
}

/** A short text over the map about the switch itself, or null when there's nothing to say. */
export function mapNote({ layers, ground, note }: MapSwitch): string | null {
  if (note !== null) return '3D needs internet. Showing the flat map.';
  if (layers.length > 1 && layers[0].kind === '3d') return 'Loading 3D…';
  return ground?.mountains === false ? "Can't show the mountains right now." : null;
}
