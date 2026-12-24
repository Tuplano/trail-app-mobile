import { nextMode, START_IN_3D } from '../replay-mode';

const ready3D = nextMode(START_IN_3D, { type: 'ready', map: '3d' });

describe('which map shows the replay', () => {
  it('stays in 3D once that has loaded', () => {
    expect(ready3D).toEqual({ map: '3d', ready: true, failed: false });
    expect(nextMode(ready3D, { type: 'timeout' })).toBe(ready3D);
  });

  it('goes to the simple map, saying why, when 3D takes too long', () => {
    expect(nextMode(START_IN_3D, { type: 'timeout' })).toEqual({
      map: 'simple',
      ready: false,
      failed: true,
    });
  });

  it('does the same when 3D breaks, before or after it loaded', () => {
    for (const mode of [START_IN_3D, ready3D]) {
      expect(nextMode(mode, { type: 'failed' })).toMatchObject({ map: 'simple', failed: true });
    }
  });

  it('switches either way without calling it a failure', () => {
    const simple = nextMode(ready3D, { type: 'switch' });
    expect(simple).toEqual({ map: 'simple', ready: false, failed: false });
    expect(nextMode(simple, { type: 'switch' })).toEqual(START_IN_3D);
  });

  it('ignores news from the map that was just replaced', () => {
    const simple = nextMode(START_IN_3D, { type: 'timeout' });
    expect(nextMode(simple, { type: 'ready', map: '3d' })).toBe(simple);
    expect(nextMode(simple, { type: 'failed' })).toBe(simple);
    expect(nextMode(simple, { type: 'timeout' })).toBe(simple);
  });
});
