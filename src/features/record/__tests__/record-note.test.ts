import { recordNote } from '../record-note';

describe('recordNote', () => {
  it('warns an iPhone against swiping the app away while recording', () => {
    expect(recordNote({ os: 'ios', status: 'recording', restored: false })).toBe(
      "You can lock your phone, but don't swipe Bakas away: that stops the recording.",
    );
  });

  it('says nothing on Android, or when an iPhone is not recording', () => {
    expect(recordNote({ os: 'android', status: 'recording', restored: false })).toBeNull();
    for (const status of ['idle', 'paused', 'finished'] as const) {
      expect(recordNote({ os: 'ios', status, restored: false })).toBeNull();
    }
  });

  it('shows the restored note instead of the warning', () => {
    for (const os of ['ios', 'android']) {
      expect(recordNote({ os, status: 'recording', restored: true })).toMatch(/picked up/);
      expect(recordNote({ os, status: 'paused', restored: true })).toMatch(/Resume when/);
    }
  });

  it('drops the restored note once the hike is finished', () => {
    expect(recordNote({ os: 'ios', status: 'finished', restored: true })).toBeNull();
  });
});
