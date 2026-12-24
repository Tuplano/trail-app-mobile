#!/usr/bin/env node
/**
 * Copies MapLibre GL JS's worker into the app as text
 * (src/features/replay/map-worker.generated.js).
 *
 * MapLibre reads map tiles in a web worker, which it loads from a file of its
 * own. The 3D replay's page is opened from the app's files, and a browser
 * won't start a worker from there. So the page carries the worker as text and
 * starts it from memory.
 *
 * Run `npm run sync:map-worker` after changing the version of maplibre-gl. A
 * test fails while the copy is out of date.
 */
const fs = require('node:fs');
const path = require('node:path');

const APP_ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(APP_ROOT, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
const TARGET = path.join(APP_ROOT, 'src/features/replay/map-worker.generated.js');

/** What the copy should be, for the installed version of maplibre-gl. */
function workerModule() {
  const worker = fs
    .readFileSync(SOURCE, 'utf8')
    // Points at a file that isn't there.
    .replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
  return (
    "// MapLibre GL JS's worker as text, made by `npm run sync:map-worker`. Do not edit.\n" +
    `export const MAP_WORKER = ${JSON.stringify(worker)};\n`
  );
}

module.exports = { TARGET, workerModule };

if (require.main === module) {
  fs.writeFileSync(TARGET, workerModule());
  console.log(`Wrote ${path.relative(APP_ROOT, TARGET)}`);
}
