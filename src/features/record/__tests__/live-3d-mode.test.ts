import {
  FIRST_PAGE,
  live3DProblem,
  live3DScreen,
  type Live3DEvent,
  type Live3DMode,
  next3DMode,
} from '../live-3d-mode';

const after = (...types: Live3DEvent['type'][]): Live3DMode =>
  types.reduce((mode, type) => next3DMode(mode, { type }), FIRST_PAGE);

describe('next3DMode', () => {
  it('shows the map once the page is ready, and then ignores the timeout', () => {
    expect(after('ready').phase).toBe('ready');
    expect(after('ready', 'timeout').phase).toBe('ready');
  });

  it('fails on an error, a crash after loading, or the timeout', () => {
    expect(after('failed').phase).toBe('failed');
    expect(after('ready', 'failed').phase).toBe('failed');
    expect(after('timeout').phase).toBe('failed');
    expect(after('timeout', 'ready').phase).toBe('failed');
  });

  it('tries again with a new page', () => {
    expect(after('failed', 'retry')).toEqual({
      phase: 'loading',
      page: 2,
      hidden: false,
      insist: true,
    });
  });

  it('drops the page in the background and builds a new one on return', () => {
    expect(after('ready', 'background')).toMatchObject({ phase: 'loading', page: 2, hidden: true });
    expect(after('ready', 'background', 'foreground')).toMatchObject({
      phase: 'loading',
      page: 2,
      hidden: false,
    });
    expect(after('ready', 'background', 'background').page).toBe(2);
  });

  it('ignores a page that is gone', () => {
    for (const late of ['ready', 'failed', 'timeout'] as const) {
      expect(after('ready', 'background', late).phase).toBe('loading');
    }
  });

  it('keeps a failure through the background, until Try again', () => {
    expect(after('failed', 'background', 'foreground').phase).toBe('failed');
  });

  it('changes nothing when the app only looked away', () => {
    const mode = after('ready');
    expect(next3DMode(mode, { type: 'foreground' })).toBe(mode);
  });
});

describe('live3DScreen', () => {
  const screen = (over: Partial<Parameters<typeof live3DScreen>[0]> = {}) =>
    live3DScreen({ mode: FIRST_PAGE, online: true, access: 'ready', spotKnown: true, ...over });

  it('loads when there is a place to show', () => {
    expect(screen()).toBe('loading');
    expect(screen({ online: null, access: null })).toBe('loading');
    expect(screen({ mode: after('ready') })).toBe('map');
  });

  it('waits for the first position', () => {
    expect(screen({ spotKnown: false })).toBe('locating');
    expect(screen({ spotKnown: false, access: null })).toBe('locating');
    expect(screen({ spotKnown: false, access: 'ask-background' })).toBe('locating');
  });

  it("says so when the phone won't tell where it is", () => {
    expect(screen({ spotKnown: false, access: 'ask-foreground' })).toBe('no-access');
    expect(screen({ spotKnown: false, access: 'services-off' })).toBe('no-access');
  });

  it('says it needs internet, unless told to try anyway', () => {
    expect(screen({ online: false })).toBe('offline');
    expect(screen({ online: false, spotKnown: false })).toBe('offline');
    expect(screen({ online: false, mode: after('retry') })).toBe('loading');
  });

  it('keeps showing what is there when the signal is lost', () => {
    expect(screen({ online: false, mode: after('ready') })).toBe('map');
  });

  it('shows a failure whatever else is going on', () => {
    expect(screen({ online: false, spotKnown: false, mode: after('failed') })).toBe('failed');
  });
});

describe('live3DProblem', () => {
  it('has none while there is a map or it is on its way', () => {
    for (const screen of ['map', 'loading', 'locating'] as const) {
      expect(live3DProblem(screen, true)).toBeNull();
    }
  });

  it('says the recording carries on only while recording', () => {
    expect(live3DProblem('offline', true)?.body).toBe(
      '3D needs internet. Your recording carries on.',
    );
    expect(live3DProblem('failed', false)?.body).toBe('3D needs internet.');
  });

  it('offers to try again only where that helps', () => {
    expect(live3DProblem('offline', false)?.canRetry).toBe(true);
    expect(live3DProblem('failed', false)?.canRetry).toBe(true);
    expect(live3DProblem('no-access', false)?.canRetry).toBe(false);
  });
});
