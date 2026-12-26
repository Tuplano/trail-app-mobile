/**
 * Reading land heights out of Terrarium tiles: pictures whose colours are
 * heights. Pure maths; map-mountains.ts fetches the tiles.
 */

const TILE_POINTS = 256;

export type TileSpot = {
  /** The tile's place at this zoom level. */
  x: number;
  y: number;
  /** The pixel in it. */
  px: number;
  py: number;
};

/** Which tile, and which pixel of it, holds a place. */
export function tileSpot(lng: number, lat: number, zoom: number): TileSpot {
  const size = 2 ** zoom * TILE_POINTS;
  const sin = Math.sin((lat * Math.PI) / 180);
  // Around the world and back, for longitudes past 180.
  const x = Math.floor((((lng + 180) / 360) * size) % size);
  const col = x < 0 ? x + size : x;
  const row = Math.max(
    0,
    Math.min(size - 1, Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size)),
  );
  return {
    x: Math.floor(col / TILE_POINTS),
    y: Math.floor(row / TILE_POINTS),
    px: col % TILE_POINTS,
    py: row % TILE_POINTS,
  };
}

/** The closest zoom level that needs at most `maxTiles` tiles for these spots. */
export function heightZoom(
  spots: readonly { lng: number; lat: number }[],
  maxZoom: number,
  maxTiles = 24,
): number {
  for (let zoom = maxZoom; zoom > 0; zoom--) {
    const tiles = new Set(
      spots.map((s) => {
        const { x, y } = tileSpot(s.lng, s.lat, zoom);
        return `${x}/${y}`;
      }),
    );
    if (tiles.size <= maxTiles) return zoom;
  }
  return 0;
}

/** A pixel's height in meters, or null where the tile has no data (black). */
export function terrariumHeight(red: number, green: number, blue: number): number | null {
  if (red === 0 && green === 0 && blue === 0) return null;
  return red * 256 + green + blue / 256 - 32768;
}

/** The highest point of a tile's pixels, in meters. */
export function highestIn(pixels: Uint8ClampedArray): number {
  let highest = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const height = terrariumHeight(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (height !== null && height > highest) highest = height;
  }
  return highest;
}

/** Each height averaged with its neighbours: the pixels are steps, the ground isn't. */
export function smoothProfile(heights: readonly number[], reach = 3): number[] {
  return heights.map((_, i) => {
    // The same reach both ways, so the ends keep their own height.
    const r = Math.min(reach, i, heights.length - 1 - i);
    const near = heights.slice(i - r, i + r + 1);
    return near.reduce((sum, h) => sum + h, 0) / near.length;
  });
}

/**
 * The land's colours (height, colour, height, colour…) for a hike that goes up
 * to `highestM`. As they are for a low one; stretched for a higher one, or
 * everything around a 2,000 m trail would be the colour of bare rock.
 */
export function landRamp(
  colors: readonly (readonly [height: number, color: string])[],
  highestM: number,
): (number | string)[] {
  const top = colors[colors.length - 1][0];
  const stretch = Math.max(1, highestM / top);
  return colors.flatMap(([height, color]) => [height * stretch, color]);
}
