import { mapNote, type MapSwitch, type MapSwitchEvent, nextMaps, openMaps } from '../map-switch';

const SEEN = { shown: true, focused: true, background: false };
const OPEN = openMaps(SEEN);
const TAP: MapSwitchEvent = { type: 'tap', online: true };
const HOME: MapSwitchEvent = { type: 'where', where: { background: true }, online: true };
const RETURN: MapSwitchEvent = { type: 'where', where: { background: false }, online: true };

const after = (start: MapSwitch, ...events: MapSwitchEvent[]) => events.reduce(nextMaps, start);
/** The maps from back to front, e.g. "3d 2d": 3D loading behind the flat one. */
const kinds = (maps: MapSwitch) => maps.layers.map((layer) => layer.kind).join(' ');
/** Tells that the map at the back has drawn its first view. */
const drawn = (maps: MapSwitch) => nextMaps(maps, { type: 'drawn', id: maps.layers[0].id });

const LOADING = after(OPEN, TAP);
const IN_3D = drawn(LOADING);

describe('switching', () => {
  it('starts flat', () => {
    expect(kinds(OPEN)).toBe('2d');
    expect(mapNote(OPEN)).toBeNull();
  });

  it('keeps the flat map in front until 3D is drawn, and then drops it', () => {
    expect(kinds(LOADING)).toBe('3d 2d');
    expect(LOADING.want).toBe('3d');
    expect(mapNote(LOADING)).toBe('Loading 3D…');
    expect(kinds(IN_3D)).toBe('3d');
    expect(mapNote(IN_3D)).toBeNull();
  });

  it('goes back the same way', () => {
    const leaving = after(IN_3D, TAP);
    expect(leaving.want).toBe('2d');
    expect(kinds(leaving)).toBe('2d 3d');
    expect(mapNote(leaving)).toBeNull();
    expect(kinds(drawn(leaving))).toBe('2d');
  });

  it('can be called off halfway, both ways', () => {
    expect(after(LOADING, TAP)).toMatchObject({ want: '2d', layers: OPEN.layers });
    expect(after(IN_3D, TAP, TAP)).toMatchObject({ want: '3d', layers: IN_3D.layers });
  });

  it('never keeps the flat map waiting for long', () => {
    const leaving = after(IN_3D, TAP);
    expect(kinds(nextMaps(leaving, { type: 'late', id: leaving.layers[0].id }))).toBe('2d');
  });

  it('ignores a map that is gone or shows already', () => {
    const page = LOADING.layers[0].id;
    const calledOff = after(LOADING, TAP);
    for (const type of ['drawn', 'failed', 'late'] as const) {
      expect(nextMaps(calledOff, { type, id: page })).toBe(calledOff);
    }
    expect(nextMaps(IN_3D, { type: 'late', id: page })).toBe(IN_3D);
    const ground = { heightM: 100, mountains: true };
    expect(nextMaps(calledOff, { type: 'ground', id: page, ground })).toBe(calledOff);
  });
});

describe('when 3D is not possible', () => {
  const NOTE = '3D needs internet. Showing the flat map.';

  it('stays flat without signal, with a note that goes away', () => {
    const offline = after(OPEN, { type: 'tap', online: false });
    expect(offline).toMatchObject({ want: '2d', layers: OPEN.layers });
    expect(mapNote(offline)).toBe(NOTE);
    expect(mapNote(after(offline, { type: 'note-over' }))).toBeNull();
    expect(mapNote(after(offline, TAP))).toBe('Loading 3D…');
    // Another tap without signal shows it for the full time again.
    expect(after(offline, { type: 'tap', online: false }).note).not.toBe(offline.note);
  });

  it('tries while the signal is not known yet', () => {
    expect(kinds(after(OPEN, { type: 'tap', online: null }))).toBe('3d 2d');
  });

  it('stays flat when the page fails or takes too long', () => {
    for (const type of ['failed', 'late'] as const) {
      const failed = nextMaps(LOADING, { type, id: LOADING.layers[0].id });
      expect(failed).toMatchObject({ want: '2d', layers: OPEN.layers });
      expect(mapNote(failed)).toBe(NOTE);
    }
  });

  it('goes back to a new flat map when the page crashes later', () => {
    const crashed = nextMaps(IN_3D, { type: 'failed', id: IN_3D.layers[0].id });
    expect(kinds(crashed)).toBe('2d');
    expect(crashed.want).toBe('2d');
    expect(mapNote(crashed)).toBe(NOTE);
  });

  it('says nothing of a crash while leaving 3D anyway', () => {
    const leaving = after(IN_3D, TAP);
    const crashed = nextMaps(leaving, { type: 'failed', id: leaving.layers[1].id });
    expect(kinds(crashed)).toBe('2d');
    expect(mapNote(crashed)).toBeNull();
  });

  it('keeps what is there when the signal is lost', () => {
    const lost = after(IN_3D, { type: 'where', where: {}, online: false });
    expect(lost.layers).toBe(IN_3D.layers);
    expect(mapNote(lost)).toBeNull();
  });

  it('says so when only the mountains are missing', () => {
    const { id } = IN_3D.layers[0];
    const say = (mountains: boolean) =>
      nextMaps(IN_3D, { type: 'ground', id, ground: { heightM: null, mountains } });
    expect(mapNote(say(false))).toBe("Can't show the mountains right now.");
    expect(mapNote(say(true))).toBeNull();
  });
});

describe('no 3D page while nobody sees it', () => {
  const places: [string, MapSwitchEvent, MapSwitchEvent][] = [
    ['the background', HOME, RETURN],
    [
      'another tab',
      { type: 'where', where: { focused: false }, online: true },
      { type: 'where', where: { focused: true }, online: true },
    ],
    [
      'the stats layout',
      { type: 'where', where: { shown: false }, online: true },
      { type: 'where', where: { shown: true }, online: true },
    ],
  ];

  it.each(places)('drops it for %s, and loads it again behind the flat map', (_, go, back) => {
    for (const start of [LOADING, IN_3D, after(IN_3D, TAP)]) {
      const away = after(start, go);
      expect(kinds(away)).not.toContain('3d');
      expect(away.ground).toBeNull();
      // Coming back shows the choice that was made.
      expect(kinds(after(away, back))).toBe(start.want === '3d' ? '3d 2d' : '2d');
    }
  });

  it('builds a new page, so late news from the old one is ignored', () => {
    const again = after(IN_3D, HOME, RETURN);
    expect(again.layers[0].id).toBeGreaterThan(IN_3D.layers[0].id);
    expect(nextMaps(again, { type: 'drawn', id: IN_3D.layers[0].id })).toBe(again);
  });

  it('keeps the flat map through the background', () => {
    expect(after(OPEN, HOME, RETURN).layers).toEqual(OPEN.layers);
  });

  it('waits until every reason to hide it is gone', () => {
    const away = after(IN_3D, HOME, { type: 'where', where: { focused: false }, online: true });
    expect(kinds(after(away, RETURN))).toBe('');
  });

  it('comes back flat, with the note, when the signal went meanwhile', () => {
    const back = after(IN_3D, HOME, { ...RETURN, online: false } as MapSwitchEvent);
    expect(kinds(back)).toBe('2d');
    expect(back.want).toBe('2d');
    expect(mapNote(back)).not.toBeNull();
  });

  it('is flat from Finish on, also when that happened in the stats layout', () => {
    expect(after(IN_3D, { type: 'only-2d' })).toMatchObject({ want: '2d', ground: null });
    expect(kinds(after(IN_3D, { type: 'only-2d' }))).toBe('2d');
    const inStats = after(IN_3D, { type: 'where', where: { shown: false }, online: true });
    const later = after(inStats, { type: 'only-2d' }, {
      type: 'where',
      where: { shown: true },
      online: true,
    });
    expect(kinds(later)).toBe('2d');
  });

  it('has no map at all for a screen that opens unseen', () => {
    expect(openMaps({ ...SEEN, focused: false }).layers).toEqual([]);
  });
});
