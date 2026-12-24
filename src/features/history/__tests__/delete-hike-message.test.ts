import { type DeleteHikeFacts, deleteHikeMessage } from '../delete-hike-message';

const BASE = "The hike and its route are deleted and can't be brought back.";
const names = (...list: string[]) => list.map((name) => ({ name }));

const message = ({ hike, ...facts }: Partial<DeleteHikeFacts> = {}) =>
  deleteHikeMessage({
    hike: { syncStatus: 'synced', visibility: 'private', ...hike },
    shared: false,
    postOnServer: false,
    rewards: undefined,
    online: true,
    ...facts,
  });

const PUBLIC = { syncStatus: 'synced', visibility: 'public' } as const;
const onFeed = { shared: true, postOnServer: true, hike: PUBLIC };

describe('deleteHikeMessage', () => {
  it.each(['pending', 'failed'] as const)('says nothing about XP for a %s hike', (syncStatus) => {
    expect(message({ hike: { syncStatus, visibility: 'private' }, online: false })).toBe(
      `${BASE} It's only on this phone.`,
    );
  });

  it('claims nothing while the hike is uploading', () => {
    expect(message({ hike: { syncStatus: 'syncing', visibility: 'private' } })).toBe(BASE);
  });

  it.each([
    [undefined, 'Your XP and stamps are worked out again without it.'],
    [{ xp: 0, unlocks: [] }, 'Your XP and stamps are worked out again without it.'],
    [{ xp: 1186, unlocks: [] }, 'It earned 1,186 XP. You may lose them.'],
    [{ xp: 0, unlocks: names('Saw the sunrise') }, 'It earned Saw the sunrise. You may lose it.'],
    [
      { xp: 186, unlocks: names('Saw the sunrise') },
      'It earned 186 XP and Saw the sunrise. You may lose them.',
    ],
    [
      { xp: 186, unlocks: names('Saw the sunrise', 'Distance: Sagada') },
      'It earned 186 XP, Saw the sunrise and Distance: Sagada. You may lose them.',
    ],
    [
      { xp: 186, unlocks: names('Saw the sunrise', 'Distance: Sagada', '15 km in one hike', 'After dark') },
      'It earned 186 XP, Saw the sunrise, Distance: Sagada and 2 more. You may lose them.',
    ],
  ])('says what %j means for an uploaded hike', (rewards, line) => {
    expect(message({ rewards })).toBe(`${BASE} ${line}`);
  });

  it('says the post goes too, and offline that others may still see it', () => {
    const rewards = { xp: 186, unlocks: names('Saw the sunrise') };
    const online = `${BASE} Its post is deleted too, with the photos, likes and comments. It earned 186 XP and Saw the sunrise. You may lose them.`;
    expect(message({ ...onFeed, rewards })).toBe(online);
    expect(message({ ...onFeed, rewards, online: null })).toBe(online);
    expect(message({ ...onFeed, rewards, online: false })).toBe(
      `${online} Others may still see it until this phone is back online.`,
    );
  });

  it("doesn't mention others when they can't see it", () => {
    const onlyMe = { ...onFeed, hike: { ...PUBLIC, visibility: 'private' as const } };
    expect(message({ ...onlyMe, online: false })).not.toMatch(/Others/);
    // Shared, but the post is still waiting on this phone.
    expect(message({ shared: true, hike: PUBLIC, online: false })).toBe(
      `${BASE} Its post, which isn't uploaded yet, is deleted too. Your XP and stamps are worked out again without it.`,
    );
  });
});
