import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { replayColors } from '../replay-colors';
import { momentAt, type Replay, type ReplayPoint, WALK_START } from '../timeline';
import {
  drapeBreak,
  FLOATS_PER_VERTEX,
  lineRadiusPx,
  mercator,
  parseHexColor,
  segmentDrawn,
  tileCorner,
  walkedLine,
  walkedVertices,
} from '../walked-line';

const point = (lng: number, lat: number, piece: number, at: number): ReplayPoint => ({
  lng,
  lat,
  piece,
  at,
  alongM: 0,
  distanceM: null,
  movingS: null,
  heightM: null,
  climbM: null,
});

// Two pieces, with a hidden stretch between them.
const points = [
  point(121, 14, 0, WALK_START),
  point(121.01, 14, 0, 0.3),
  point(121.02, 14.01, 1, 0.5),
  point(121.03, 14.01, 1, 0.86),
];

/** Where the drawn line ends at `progress`, as the shader would have it. */
function lineEnd({ points }: Replay, progress: number) {
  let end: { lng: number; lat: number } | null = null;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const k = a.piece === b.piece ? segmentDrawn(a.at, b.at, progress) : null;
    if (k !== null) end = { lng: a.lng + (b.lng - a.lng) * k, lat: a.lat + (b.lat - a.lat) * k };
  }
  return end;
}

describe('walkedVertices', () => {
  it('makes two triangles per segment, and none between two pieces', () => {
    const { data, count } = walkedVertices(points);
    expect(count).toBe(2 * 6);
    expect(data).toHaveLength(count * FLOATS_PER_VERTEX);
    // The second segment starts where the second piece does.
    expect(data[6 * FLOATS_PER_VERTEX + 4]).toBeCloseTo(0.5);
  });

  it('counts positions from the first point, so they stay exact', () => {
    const { origin, data } = walkedVertices(points);
    expect(origin).toEqual(mercator(points[0]));
    expect([data[0], data[1]]).toEqual([0, 0]);
    expect(data[2]).toBeCloseTo(0.01 / 360, 12);
  });

  it('takes a segment of no length', () => {
    const still = [point(121, 14, 0, 0.1), point(121, 14, 0, 0.2)];
    expect(walkedVertices(still).data.every(Number.isFinite)).toBe(true);
  });
});

describe('the end of the line', () => {
  const replay = { points, totalClimbM: null };

  it('draws nothing before the walk starts', () => {
    expect(lineEnd(replay, 0)).toBeNull();
    expect(lineEnd(replay, WALK_START)).toBeNull();
  });

  it('is at the dot while it walks', () => {
    for (const progress of [0.1, 0.2, 0.29, 0.6, 0.85]) {
      const { dot } = momentAt(replay, progress);
      expect(lineEnd(replay, progress)!.lng).toBeCloseTo(dot.lng, 9);
      expect(lineEnd(replay, progress)!.lat).toBeCloseTo(dot.lat, 9);
    }
  });

  it('waits at the end of a piece over a hidden stretch', () => {
    expect(lineEnd(replay, 0.45)).toEqual({ lng: 121.01, lat: 14 });
  });

  it('has everything at the end', () => {
    expect(lineEnd(replay, 1)).toEqual({ lng: 121.03, lat: 14.01 });
  });
});

describe('lineRadiusPx', () => {
  it("is half the width in the tile's pixels", () => {
    // A 1024 pixel picture of a tile shown 512 wide has two pixels for each.
    expect(lineRadiusPx(6, 14, 14, 1024)).toBe(6);
    expect(lineRadiusPx(6, 14, 15, 1024)).toBe(3);
    expect(lineRadiusPx(6, 13, 14, 1024)).toBe(3);
  });
});

describe('tileCorner', () => {
  it('counts from the same place as the vertices', () => {
    expect(tileCorner({ x: 2, y: 1, z: 2 }, [0.5, 0.25])).toEqual([0, 0]);
  });

  it('takes the world copy next to a route past the date line', () => {
    const [x] = tileCorner({ x: 0, y: 0, z: 10 }, [1.0001, 0.5]);
    expect(x).toBeCloseTo(-0.0001, 9);
  });
});

describe('parseHexColor', () => {
  it('reads long and short colors', () => {
    expect(parseHexColor('#ff0080')).toEqual([1, 0, 128 / 255]);
    expect(parseHexColor('#f00')).toEqual([1, 0, 0]);
    expect(() => parseHexColor(replayColors.walked)).not.toThrow();
  });

  it('refuses anything else', () => {
    expect(() => parseHexColor('orange')).toThrow();
  });
});

/** Just enough of WebGL: every call is recorded, shaders compile unless told not to. */
function fakeGl({ compiles = true, links = true } = {}) {
  const calls: string[] = [];
  const gl = new Proxy(
    {
      getShaderParameter: () => compiles,
      getProgramParameter: () => links,
      getShaderInfoLog: () => 'bad shader',
      getProgramInfoLog: () => 'bad program',
    } as Record<string, unknown>,
    {
      get: (known, name: string) =>
        known[name] ??
        (/^[A-Z_]+$/.test(name)
          ? name
          : () => {
              calls.push(name);
              return {};
            }),
    },
  ) as unknown as WebGL2RenderingContext;
  return { gl, calls };
}

describe('walkedLine', () => {
  const make = () => walkedLine({ id: 'walked', points, color: '#ffb347', width: 6 });
  const map = { triggerRepaint: jest.fn() } as never;
  const tile = { tileID: { canonical: { x: 0, y: 0, z: 1 }, wrap: 0 }, width: 1024, height: 1024 };

  it('raises its revision each time, so the ground is painted again', () => {
    const line = make();
    line.onAdd!(map, fakeGl().gl);
    line.show(0.2, 14);
    line.show(0.2, 14);
    expect(line.terrainTileRevision).toBe(2);
  });

  it('draws into a terrain tile and lets go of its buffers', () => {
    const { gl, calls } = fakeGl();
    const line = make();
    line.onAdd!(map, gl);
    line.renderToTerrainTile(gl, tile);
    expect(calls).toContain('drawArrays');
    line.onRemove!(map, gl);
    expect(calls).toEqual(
      expect.arrayContaining(['deleteProgram', 'deleteVertexArray', 'deleteBuffer']),
    );
  });

  it.each([
    [{ compiles: false }, 'bad shader'],
    [{ links: false }, 'bad program'],
  ])('reports shaders that fail instead of throwing (%o)', (options, log) => {
    const { gl, calls } = fakeGl(options);
    const line = make();
    expect(() => line.onAdd!(map, gl)).not.toThrow();
    expect(line.failure).toContain(log);
    line.renderToTerrainTile(gl, tile);
    expect(calls).not.toContain('drawArrays');
  });

  it('keeps the ground apart with a layer that is not painted into it', () => {
    expect(drapeBreak('gap').renderToTerrainTile).toBeUndefined();
  });
});

// If this fails, maplibre-gl changed the experimental API the line is built on:
// see walked-line.ts. Without it the line would silently not show.
it('the installed MapLibre still drapes custom layers over the terrain', () => {
  const dist = join(__dirname, '../../../../node_modules/maplibre-gl/dist');
  const code = ['maplibre-gl.mjs', 'maplibre-gl-shared.mjs']
    .map((file) => readFileSync(join(dist, file), 'utf8'))
    .join('');
  expect(code).toContain('renderToTerrainTile');
  expect(code).toContain('terrainTileRevision');
});
