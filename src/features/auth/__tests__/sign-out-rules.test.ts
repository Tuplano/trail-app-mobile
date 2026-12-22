import { signOutBlocker } from '../sign-out-rules';

describe('signOutBlocker', () => {
  it('blocks signing out during a hike, recording or paused', () => {
    expect(signOutBlocker('recording')).toMatch(/Finish or discard it on Record first/);
    expect(signOutBlocker('paused')).toMatch(/Finish or discard it on Record first/);
  });

  it('blocks it while a finished hike waits to be saved or discarded', () => {
    expect(signOutBlocker('finished')).toBe(
      "You have a hike you haven't saved yet. Save or discard it on Record first.",
    );
  });

  it('allows it otherwise', () => {
    expect(signOutBlocker('idle')).toBeNull();
  });
});
