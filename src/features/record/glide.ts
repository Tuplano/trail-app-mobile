import type { LngLat } from '@maplibre/maplibre-react-native';

import type { PathPoint } from '@/db/track-points';
import { haversineDistance } from '@/tracking/geo/distance';

import type { Here } from './gps-fix';
import { toLngLat } from './track-shape';

/**
 * How long the dot glides to a new position, in ms: as long as the last
 * update took to come, so it keeps moving like the hiker does, within these.
 * The line gets a point after each 5 m, about 4 s of walking (5 s or a little
 * more on Android); with a lower maximum the dot would stop and go.
 */
const MIN_GLIDE_MS = 300;
const MAX_GLIDE_MS = 6000;

/** Further than this, in meters, is no walking: the dot goes straight there. */
const JUMP_M = 100;

/**
 * The line's end is behind when the phone was this far from it, in meters,
 * at least this long after, in ms. The line gets a point after each 5 m, so
 * by then the points must have been left out, e.g. for being inaccurate.
 */
const BEHIND_M = 15;
const BEHIND_MS = 15_000;

/** A spot for the dot. `lineAt` is the time of the line's point there, or null off the line. */
export type DotSpot = { spot: LngLat; lineAt: number | null };

/**
 * Where the dot belongs. While recording that's the end of the smoothed line,
 * so the two agree, and otherwise where the phone is. If the line has stopped
 * growing while the phone has clearly moved on, the phone wins too.
 */
export function dotTarget({
  recording,
  path,
  here,
}: {
  recording: boolean;
  path: readonly PathPoint[];
  here: Here | null;
}): DotSpot | null {
  const end = path.at(-1);
  if (!end) return here && { spot: here.spot, lineAt: null };
  const onLine: DotSpot = { spot: toLngLat(end), lineAt: end.recordedAt };
  if (!here) return onLine;
  if (recording) {
    // A poor fix only says it moved once it's further off than it may be wrong.
    const behindM = Math.max(BEHIND_M, here.accuracyM ?? 0);
    const behind =
      here.at - end.recordedAt > BEHIND_MS && metersBetween(onLine.spot, here.spot) > behindM;
    if (!behind) return onLine;
  }
  return { spot: here.spot, lineAt: null };
}

/** The dot on its way: from one place, past zero or more points of the line, to the last. */
export type Glide = {
  from: LngLat;
  to: DotSpot[];
  startedAt: number;
  /** 0: it is there already. */
  durationMs: number;
  /**
   * The time of the last point of the line the dot had passed when it set
   * off; the line is drawn up to there, and the rest grows with the dot. Null
   * when the dot isn't on the line, which is then drawn whole.
   */
  lineFrom: number | null;
};

/**
 * The glide to `target`, from wherever the dot is shown at `now`. The same
 * object as `glide` when the target didn't change. With `still` (less motion
 * asked for, or nobody looking) the dot is simply there.
 */
export function nextGlide(
  glide: Glide | null,
  target: DotSpot,
  path: readonly PathPoint[],
  { now, still }: { now: number; still: boolean },
): Glide {
  const aim = glide?.to.at(-1);
  if (glide && aim && isSame(aim, target)) return glide;

  const there: Glide = {
    from: target.spot,
    to: [target],
    startedAt: now,
    durationMs: 0,
    lineFrom: target.lineAt,
  };
  if (!glide || still) return there;

  const shown = glideAt(glide, now);
  // Along the line, so it doesn't cut a corner when several points came at once.
  const along = target.lineAt === null ? [] : pointsAfter(path, shown.lineAt);
  const to = along.length > 0 ? along : [target];
  if (lengthOf([shown.spot, ...to.map((t) => t.spot)]) > JUMP_M) return there;
  return {
    from: shown.spot,
    to,
    startedAt: now,
    durationMs: Math.min(Math.max(now - glide.startedAt, MIN_GLIDE_MS), MAX_GLIDE_MS),
    lineFrom: along.length > 0 ? shown.lineAt : null,
  };
}

/** Where a glide is at `now`, at a steady speed, and the line's points it has passed. */
export function glideAt(glide: Glide, now: number): DotSpot & { passed: LngLat[] } {
  const { from, to, startedAt, durationMs, lineFrom } = glide;
  const spots = to.map((t) => t.spot);
  const share = durationMs > 0 ? Math.min(Math.max((now - startedAt) / durationMs, 0), 1) : 1;
  if (share === 1) return { ...to[to.length - 1], passed: spots.slice(0, -1) };

  let left = share * lengthOf([from, ...spots]);
  let last: LngLat = from;
  for (let i = 0; i < spots.length; i++) {
    const step = metersBetween(last, spots[i]);
    if (left < step) {
      return {
        spot: between(last, spots[i], left / step),
        lineAt: i > 0 ? to[i - 1].lineAt : lineFrom,
        passed: spots.slice(0, i),
      };
    }
    left -= step;
    last = spots[i];
  }
  return { ...to[to.length - 1], passed: spots.slice(0, -1) };
}

/** How many of the path's points are drawn as the settled line; the tip carries on from there. */
export function settledCount(path: readonly PathPoint[], lineFrom: number | null): number {
  if (lineFrom === null) return path.length;
  const next = path.findLastIndex((p) => p.recordedAt <= lineFrom) + 1;
  return next || path.length; // 0: a different line than the dot was on
}

/** The line's points the dot still has to pass, or none when it isn't on this line. */
function pointsAfter(path: readonly PathPoint[], lineAt: number | null): DotSpot[] {
  const settled = settledCount(path, lineAt);
  return path.slice(settled).map((p) => ({ spot: toLngLat(p), lineAt: p.recordedAt }));
}

const isSame = (a: DotSpot, b: DotSpot) =>
  a.lineAt === b.lineAt && a.spot[0] === b.spot[0] && a.spot[1] === b.spot[1];

const metersBetween = ([aLng, aLat]: LngLat, [bLng, bLat]: LngLat) =>
  haversineDistance({ lat: aLat, lng: aLng }, { lat: bLat, lng: bLng });

const lengthOf = (spots: readonly LngLat[]) =>
  spots.slice(1).reduce((sum, spot, i) => sum + metersBetween(spots[i], spot), 0);

/** Part of the way from `a` to `b`, the short way round at the 180° line. */
function between(a: LngLat, b: LngLat, share: number): LngLat {
  const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;
  const lngOff = wrap(b[0] - a[0]);
  return [wrap(a[0] + lngOff * share), a[1] + (b[1] - a[1]) * share];
}
