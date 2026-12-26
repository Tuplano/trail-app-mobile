import type { CustomLayerInterface, Map as MapLibreMap } from 'maplibre-gl';

import type { ReplayPoint } from './timeline';

/*
 * The walked part of the route, drawn without ever changing its data.
 *
 * On 3D terrain MapLibre paints flat layers into a picture per piece of ground
 * and drapes that over the mountains. Changing a GeoJSON source throws away all
 * pictures of the pieces it touches, so a line made longer 12 times a second
 * had the roads, buildings and shading under it repainted just as often.
 *
 * This layer keeps the whole route in one buffer and lets the graphics chip
 * stop drawing at the current moment. Only the picture that holds the route is
 * painted again (see `drapeBreak`).
 *
 * `renderToTerrainTile` and `terrainTileRevision` are marked experimental by
 * MapLibre. __tests__/walked-line.test.ts fails if an update drops them.
 */

/** Across one map tile at its own zoom, in CSS pixels. */
const TILE_CSS_PX = 512;

/** Start x, y, end x, y, start time, end time, which end, which side. */
export const FLOATS_PER_VERTEX = 8;

/** Two triangles per segment, as [end: 0 start or 1 end, side: -1 or 1]. */
const CORNERS = [
  [0, -1],
  [1, -1],
  [0, 1],
  [0, 1],
  [1, -1],
  [1, 1],
] as const;

/** A position on the flat world map, from 0 to 1 from the west and from the north. */
export function mercator({ lng, lat }: { lng: number; lat: number }): [number, number] {
  const north = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return [(lng + 180) / 360, (1 - north / Math.PI) / 2];
}

/**
 * The corners of every segment of the route. Positions count from the first
 * point: the graphics chip's numbers are too coarse for positions on the whole
 * world, but fine for distances within a hike. Nothing joins two pieces.
 */
export function walkedVertices(points: readonly ReplayPoint[]): {
  origin: [number, number];
  data: Float32Array;
  count: number;
} {
  const origin = mercator(points[0]);
  const local = (point: ReplayPoint) => mercator(point).map((v, i) => v - origin[i]);
  const data: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (a.piece !== b.piece) continue;
    const segment = [...local(a), ...local(b), a.at, b.at];
    for (const corner of CORNERS) data.push(...segment, ...corner);
  }
  return { origin, data: new Float32Array(data), count: data.length / FLOATS_PER_VERTEX };
}

/**
 * How much of a segment is walked at `progress`, from 0 to 1, or null when
 * none of it is. The shader below does the same; keep the two alike. It ends
 * the line where momentAt (timeline.ts) puts the dot.
 */
export function segmentDrawn(from: number, to: number, progress: number): number | null {
  if (progress <= from) return null; // Not even a round end: no blob before the walk.
  return to > from ? Math.min(1, (progress - from) / (to - from)) : 1;
}

/**
 * Half the line's width in pixels of a terrain tile's picture, so that it
 * looks `cssWidth` wide at the map's zoom.
 */
export function lineRadiusPx(
  cssWidth: number,
  tileZoom: number,
  mapZoom: number,
  texturePx: number,
): number {
  const tileOnScreenPx = TILE_CSS_PX * 2 ** (mapZoom - tileZoom);
  return (cssWidth / 2) * (texturePx / tileOnScreenPx);
}

/**
 * A tile's north-west corner, counted from `origin` like the vertices. It takes
 * the copy of the world nearest the route, for a hike across the date line.
 */
export function tileCorner(
  { x, y, z }: { x: number; y: number; z: number },
  origin: readonly [number, number],
): [number, number] {
  const size = 2 ** -z;
  const worlds = Math.round((x + 0.5) * size - origin[0]);
  return [x * size - worlds - origin[0], y * size - origin[1]];
}

/** '#rgb' or '#rrggbb' as red, green and blue from 0 to 1. */
export function parseHexColor(color: string): [number, number, number] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) throw new Error(`Not a hex color: ${color}`);
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  const part = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
  return [part(0), part(2), part(4)];
}

// A box around each segment, wide enough for its round ends and soft edge.
const VERTEX_SHADER = `#version 300 es
in vec4 a_segment;
in vec2 a_time;
in vec2 a_corner;
uniform vec2 u_tile;
uniform float u_scale;
uniform float u_size;
uniform float u_radius;
out vec2 v_pixel;
flat out vec2 v_from;
flat out vec2 v_to;
flat out vec2 v_time;
void main() {
  vec2 from = (a_segment.xy - u_tile) * u_scale;
  vec2 to = (a_segment.zw - u_tile) * u_scale;
  vec2 along = to - from;
  along = length(along) > 0.0 ? normalize(along) : vec2(1.0, 0.0);
  float reach = u_radius + 1.0;
  v_pixel = mix(from - along * reach, to + along * reach, a_corner.x)
    + vec2(-along.y, along.x) * a_corner.y * reach;
  v_from = from;
  v_to = to;
  v_time = a_time;
  // Pixels count from the tile's north-west corner, clip space from the south-west.
  gl_Position = vec4(v_pixel.x / u_size * 2.0 - 1.0, 1.0 - v_pixel.y / u_size * 2.0, 0.0, 1.0);
}`;

// Each segment as far as it has been walked, with round ends.
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_pixel;
flat in vec2 v_from;
flat in vec2 v_to;
flat in vec2 v_time;
uniform float u_progress;
uniform float u_radius;
uniform vec3 u_color;
out vec4 color;
void main() {
  if (u_progress <= v_time.x) discard;
  float walked = v_time.y > v_time.x
    ? clamp((u_progress - v_time.x) / (v_time.y - v_time.x), 0.0, 1.0)
    : 1.0;
  vec2 along = (v_to - v_from) * walked;
  float length2 = dot(along, along);
  float k = length2 > 0.0 ? clamp(dot(v_pixel - v_from, along) / length2, 0.0, 1.0) : 0.0;
  float alpha = clamp(u_radius + 0.5 - distance(v_pixel, v_from + along * k), 0.0, 1.0);
  if (alpha <= 0.0) discard;
  color = vec4(u_color * alpha, alpha);
}`;

const UNIFORMS = ['u_tile', 'u_scale', 'u_size', 'u_radius', 'u_progress', 'u_color'] as const;

export type WalkedLine = CustomLayerInterface &
  Required<Pick<CustomLayerInterface, 'renderToTerrainTile' | 'terrainTileRevision'>> & {
    /** Why it can't draw, set when it was added to the map; null when it can. */
    failure: string | null;
    /** Draws the line up to `progress`, as wide as it should be at the map's `zoom`. */
    show: (progress: number, zoom: number) => void;
  };

/**
 * The layer that draws the walked line, on terrain only. When the graphics
 * chip refuses its shaders it doesn't throw, which would leave the map half
 * set up, but says so in `failure`.
 */
export function walkedLine({
  id,
  points,
  color,
  width,
}: {
  id: string;
  points: readonly ReplayPoint[];
  color: string;
  width: number;
}): WalkedLine {
  const { origin, data, count } = walkedVertices(points);
  const rgb = parseHexColor(color);
  let map: MapLibreMap | null = null;
  let drawing: {
    program: WebGLProgram;
    vertices: WebGLVertexArrayObject;
    buffer: WebGLBuffer;
    uniforms: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  } | null = null;
  let progress = 0;
  let zoom = 0;

  function setUp(gl: WebGL2RenderingContext): NonNullable<typeof drawing> {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      const compiled = gl.getShaderParameter(shader, gl.COMPILE_STATUS);
      const log = compiled ? '' : gl.getShaderInfoLog(shader);
      if (compiled) gl.attachShader(program, shader);
      // Freed along with the program.
      gl.deleteShader(shader);
      if (!compiled) {
        gl.deleteProgram(program);
        throw new Error(`A shader didn't compile: ${log}`);
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`The shaders didn't link: ${log}`);
    }

    // This runs between frames, where MapLibre remembers what it left bound and
    // won't bind it again. So put that back afterwards.
    const boundVertices = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const boundBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const vertices = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vertices);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const bytes = Float32Array.BYTES_PER_ELEMENT;
    for (const [name, size, offset] of [
      ['a_segment', 4, 0],
      ['a_time', 2, 4],
      ['a_corner', 2, 6],
    ] as const) {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(
        at,
        size,
        gl.FLOAT,
        false,
        FLOATS_PER_VERTEX * bytes,
        offset * bytes,
      );
    }
    gl.bindVertexArray(boundVertices);
    gl.bindBuffer(gl.ARRAY_BUFFER, boundBuffer);

    const uniforms = Object.fromEntries(
      UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
    ) as NonNullable<typeof drawing>['uniforms'];
    return { program, vertices, buffer, uniforms };
  }

  const layer: WalkedLine = {
    id,
    type: 'custom',
    terrainTileRevision: 0,
    failure: null,

    onAdd(addedTo, gl) {
      map = addedTo;
      try {
        drawing = setUp(gl);
      } catch (error) {
        layer.failure = error instanceof Error ? error.message : String(error);
      }
    },

    onRemove(_, gl) {
      if (drawing) {
        gl.deleteProgram(drawing.program);
        gl.deleteVertexArray(drawing.vertices);
        gl.deleteBuffer(drawing.buffer);
      }
      drawing = null;
      map = null;
    },

    show(nextProgress, nextZoom) {
      progress = nextProgress;
      zoom = nextZoom;
      // MapLibre keeps the painted ground until this number changes.
      layer.terrainTileRevision += 1;
      map?.triggerRepaint();
    },

    renderToTerrainTile(gl, { tileID: { canonical }, width: texturePx }) {
      if (!drawing) return;
      const { program, vertices, uniforms } = drawing;
      gl.useProgram(program);
      gl.bindVertexArray(vertices);
      gl.uniform2f(uniforms.u_tile, ...tileCorner(canonical, origin));
      gl.uniform1f(uniforms.u_scale, 2 ** canonical.z * texturePx);
      gl.uniform1f(uniforms.u_size, texturePx);
      gl.uniform1f(uniforms.u_radius, lineRadiusPx(width, canonical.z, zoom, texturePx));
      gl.uniform1f(uniforms.u_progress, progress);
      gl.uniform3f(uniforms.u_color, ...rgb);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.bindVertexArray(null);
    },

    // Only for a map without terrain, which the replay never has.
    render() {},
  };
  return layer;
}

/**
 * A layer that draws nothing. MapLibre paints neighbouring flat layers into one
 * picture per piece of ground, and a layer like this between them starts a new
 * one. Below the route it keeps the ground's picture from being repainted with
 * the line. Place names sit there too, but none are shown from zoom 15 or so.
 */
export function drapeBreak(id: string): CustomLayerInterface {
  return { id, type: 'custom', render() {} };
}
