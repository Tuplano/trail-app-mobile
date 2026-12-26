import type { TrimmedHike } from '@/tracking/recorder-store';

import { rideText } from '../ride-text';

const trim = (startM: number, endM: number) =>
  ({ kind: 'trim', trimmed: { startM, endM } as TrimmedHike }) as const;

describe('rideText', () => {
  it('says which part looks like a ride', () => {
    expect(rideText(trim(5030, 0), 'metric')).toBe('The first 5.0 km looks like a ride.');
    expect(rideText(trim(0, 5030), 'metric')).toBe('The last 5.0 km looks like a ride.');
    expect(rideText(trim(5030, 2090), 'metric')).toBe(
      'The first 5.0 km and the last 2.1 km look like rides.',
    );
  });

  it("uses the hiker's units", () => {
    expect(rideText(trim(5030, 0), 'imperial')).toBe('The first 3.1 mi looks like a ride.');
  });

  it("explains a ride that can't be left out", () => {
    expect(rideText({ kind: 'middle' }, 'metric')).toMatch(/can't be left out/);
    expect(rideText({ kind: 'all' }, 'metric')).toMatch(/not a hike/);
  });
});
