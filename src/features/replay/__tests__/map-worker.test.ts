import { readFileSync } from 'node:fs';

import { TARGET, workerModule } from '../../../../scripts/copy-map-worker';

// If this fails, maplibre-gl changed: run `npm run sync:map-worker`.
it("the copy of MapLibre's worker matches the installed version", () => {
  expect(readFileSync(TARGET, 'utf8') === workerModule()).toBe(true);
});
