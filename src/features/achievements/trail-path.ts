import type { Area } from './stamp-shapes';

/** A route's shape from the API: [x, y] points in a 0 to 100 box, no coordinates. */
export type Trail = readonly (readonly number[])[];

/** A simple mountain, for a stamp whose hike or route is gone. */
export const MOUNTAIN: Trail = [
  [0, 72],
  [30, 30],
  [44, 48],
  [66, 16],
  [100, 72],
];

export type Spot = { x: number; y: number };

/**
 * The trail drawn as large as it goes in the area, centered, keeping its
 * proportions, with where it starts and ends. Null for fewer than two points.
 *
 * `far` is the point furthest from the start. A peak stamp marks it as the
 * summit: most climbs come back the way they went up, so the end of the route
 * is the trailhead again.
 */
export function placeTrail(
  trail: Trail | null | undefined,
  area: Area,
): { d: string; start: Spot; end: Spot; far: Spot } | null {
  if (!trail || trail.length < 2) return null;
  const xs = trail.map((p) => p[0]);
  const ys = trail.map((p) => p[1]);
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - minX, Math.max(...ys) - minY];
  // A trail that goes straight east has no height to fit, and the other way round.
  const scale = Math.min(
    width > 0 ? area.width / width : Infinity,
    height > 0 ? area.height / height : Infinity,
  );
  if (!Number.isFinite(scale)) return null;
  const left = area.x + (area.width - width * scale) / 2;
  const top = area.y + (area.height - height * scale) / 2;
  const spots = trail.map((p) => ({
    x: Math.round((left + (p[0] - minX) * scale) * 10) / 10,
    y: Math.round((top + (p[1] - minY) * scale) * 10) / 10,
  }));
  const start = spots[0];
  const away = (p: Spot) => Math.hypot(p.x - start.x, p.y - start.y);
  return {
    d: `M${spots.map((p) => `${p.x} ${p.y}`).join(' L')}`,
    start,
    end: spots[spots.length - 1],
    // The later one wins a tie, so a one-way route is marked at its end.
    far: spots.reduce((best, p) => (away(p) >= away(best) ? p : best)),
  };
}
