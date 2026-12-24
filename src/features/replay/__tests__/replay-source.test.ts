import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import { createTestDb } from '@/db/__tests__/test-db';
import { saveDownloadedHike } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import type { NewTrackPoint } from '@/db/track-points';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';

import { loadReplaySource, replayProblem } from '../replay-source';

let mockDb: Db;
jest.mock('@/db/database', () => ({ getDb: async () => mockDb }));
jest.mock('expo-secure-store', () => ({}));
jest.mock('@/api/client', () => ({ api: { GET: jest.fn() } }));

const get = jest.mocked(api.GET);
const signInAs = (id: string) =>
  useAuthStore.setState({ status: 'signedIn', user: { id } } as never);

const START = 1_800_000_000_000;
/** Ten minutes north, a fix every 10 seconds. */
const walk: NewTrackPoint[] = Array.from({ length: 60 }, (_, i) => ({
  recordedAt: START + i * 10_000,
  lat: 14 + i * 0.0001,
  lng: 121,
  altitudeM: 100 + i,
  accuracyM: 5,
}));

const saveHike = (id: string, userId: string, points = walk) =>
  saveDownloadedHike(mockDb, {
    id,
    userId,
    title: 'Ridge walk',
    source: 'recorded',
    visibility: 'private',
    startedAt: START,
    endedAt: START + 600_000,
    clientUpdatedAt: START,
    stats: { distanceM: 651, elevationGainM: 58, movingTimeS: 590 },
    statsSource: 'server',
    serverPostId: null,
    points,
  });

const VIEW = {
  title: null,
  startedAt: new Date(2026, 10, 6, 7).toISOString(),
  author: { id: 'jo', displayName: 'Jo Reyes' },
  distanceM: 4200,
  durationS: 9000,
  movingTimeS: 5000,
  elevationGainM: 310,
  route: {
    type: 'MultiLineString',
    coordinates: [
      [
        [121, 14],
        [121, 14.01],
      ],
      [
        [121, 14.02],
        [121, 14.03],
      ],
    ],
  },
};
const answer = (data: unknown) =>
  get.mockResolvedValue({ data, response: new Response() } as never);

beforeEach(async () => {
  jest.clearAllMocks();
  mockDb = createTestDb();
  await prepareDatabase(mockDb);
  signInAs('maya');
  answer(VIEW);
});

describe('loadReplaySource', () => {
  it('plays your own hike from this phone, with its times and saved numbers', async () => {
    await saveHike('h1', 'maya');
    const source = await loadReplaySource('h1', 'maya');
    expect(source).toMatchObject({
      title: 'Ridge walk',
      by: null,
      timed: true,
      totals: { distanceM: 651, climbM: 58, movingTimeS: 590 },
    });
    expect(source.pieces).toHaveLength(1);
    expect(source.pieces[0][0]).toMatchObject({ lng: 121, lat: 14, time: START, altitudeM: 100 });
    expect(get).not.toHaveBeenCalled();
  });

  it("asks the server for someone else's, and takes no times from it", async () => {
    const source = await loadReplaySource('h2', 'maya');
    expect(get).toHaveBeenCalledWith('/api/v1/hikes/{id}/view', { params: { path: { id: 'h2' } } });
    expect(source).toEqual({
      title: 'Morning hike',
      by: 'Jo Reyes',
      timed: false,
      totals: { distanceM: 4200, climbM: 310, movingTimeS: null },
      pieces: [
        [
          { lng: 121, lat: 14 },
          { lng: 121, lat: 14.01 },
        ],
        [
          { lng: 121, lat: 14.02 },
          { lng: 121, lat: 14.03 },
        ],
      ],
    });
  });

  it("never plays another account's hike from this phone", async () => {
    // Jo used this phone before: the points are here, but Maya gets the cut route.
    await saveHike('h1', 'jo');
    expect(await loadReplaySource('h1', 'maya')).toMatchObject({ by: 'Jo Reyes', timed: false });
  });

  it('asks the server for your own hike when its points are not here', async () => {
    await saveHike('h1', 'maya', []);
    answer({ ...VIEW, author: { id: 'maya', displayName: 'Maya' } });
    expect(await loadReplaySource('h1', 'maya')).toMatchObject({ by: null, timed: false });
  });

  it('throws away a reply that comes after someone else signed in', async () => {
    get.mockImplementation((async () => {
      signInAs('sam');
      return { data: VIEW, response: new Response() };
    }) as never);
    await expect(loadReplaySource('h2', 'maya')).rejects.toThrow();
  });

  it('gives no pieces for a hike without a route', async () => {
    answer({ ...VIEW, route: null });
    expect((await loadReplaySource('h2', 'maya')).pieces).toEqual([]);
  });

  it("passes the server's no on", async () => {
    get.mockResolvedValue({
      error: { error: { code: 'HIKE_NOT_FOUND', message: 'Hike not found' } },
      response: new Response(null, { status: 404 }),
    } as never);
    await expect(loadReplaySource('h2', 'maya')).rejects.toMatchObject({ code: 'HIKE_NOT_FOUND' });
  });
});

describe('replayProblem', () => {
  it('says a hike is gone without saying why', () => {
    expect(replayProblem(new ApiError('Hike not found', 404, 'HIKE_NOT_FOUND'))).toEqual({
      title: 'Not available',
      body: "This hike isn't available anymore.",
      canRetry: false,
    });
  });

  it('offers another try without signal or after server trouble', () => {
    expect(replayProblem(new TypeError('Network request failed'))).toMatchObject({
      title: 'No signal',
      canRetry: true,
    });
    expect(replayProblem(new ApiError('Oops', 500, 'UNKNOWN'))).toMatchObject({
      title: "Couldn't load the replay",
      body: 'Oops',
      canRetry: true,
    });
  });
});
