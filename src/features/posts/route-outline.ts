type Place = { lat: number; lng: number };
type Spot = { x: number; y: number };

/** An SVG drawing of a route: the line (path data), and where it starts and ends. */
export type RouteOutline = { d: string; start: Spot; end: Spot };

/** More points than this add nothing at thumbnail size, so the rest are skipped. */
const MAX_POINTS = 200;

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Fits a route into a `size`×`size` square, `pad` from each edge, for a
 * small picture without a map (the New post card, as in the design). North
 * is up, and longitude is narrowed by cos(latitude) so the shape isn't
 * stretched. Null when there are no points to draw.
 */
export function routeOutline(
  path: readonly Place[],
  size: number,
  pad: number,
): RouteOutline | null {
  return piecesOutline([path], { width: size, height: size }, pad);
}

/**
 * The same for a route in pieces, in a box of any shape. Each piece is a line
 * of its own: where a privacy zone cut the route, nothing is drawn.
 */
export function piecesOutline(
  route: readonly (readonly Place[])[],
  box: { width: number; height: number },
  pad: number,
): RouteOutline | null {
  const total = route.reduce((count, piece) => count + piece.length, 0);
  if (total === 0) return null;
  const step = Math.ceil(total / MAX_POINTS);
  // Every step-th point, always keeping each piece's last.
  const pieces = route
    .filter((piece) => piece.length > 0)
    .map((piece) => piece.filter((_, i) => i % step === 0 || i === piece.length - 1));
  const points = eastward(pieces.flat());

  const lats = points.map((p) => p.lat);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const squeeze = Math.cos((midLat * Math.PI) / 180);
  const xs = points.map((p) => p.lng * squeeze);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...lats),
    Math.max(...lats),
  ];

  const [innerW, innerH] = [box.width - 2 * pad, box.height - 2 * pad];
  // As large as fits both ways; a single spot (no span) sits in the middle.
  const perUnit = Math.max((maxX - minX) / innerW, (maxY - minY) / innerH);
  const scale = perUnit > 0 ? 1 / perUnit : 0;
  const offsetX = pad + (innerW - (maxX - minX) * scale) / 2;
  const offsetY = pad + (innerH - (maxY - minY) * scale) / 2;

  const spots = points.map((_, i) => ({
    x: round(offsetX + (xs[i] - minX) * scale),
    // SVG's y grows downwards; latitude grows northwards.
    y: round(offsetY + (maxY - lats[i]) * scale),
  }));
  let i = 0;
  const d = pieces
    .flatMap((piece) => piece.map((_, n) => ({ letter: n === 0 ? 'M' : 'L', spot: spots[i++] })))
    .map(({ letter, spot }) => `${letter}${spot.x} ${spot.y}`)
    .join(' ');
  return { d, start: spots[0], end: spots[spots.length - 1] };
}

/** Longitudes without the jump from 180 to -180, for a route that crosses it. */
function eastward(points: readonly Place[]): Place[] {
  const first = points[0].lng;
  return points.map((p) => ({ ...p, lng: p.lng - 360 * Math.round((p.lng - first) / 360) }));
}
