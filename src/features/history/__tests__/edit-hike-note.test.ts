import { editHikeNote } from '../edit-hike-note';

it('explains what "Only me" does to a post, or that there is none', () => {
  expect(editHikeNote({ shared: true, saved: 'public', online: true })).toBe(
    '“Only me” also hides its post from everyone else.',
  );
  expect(editHikeNote({ shared: false, saved: 'private', online: null })).toBe(
    "It isn't in the feed until you share it.",
  );
});

it('says offline that the change goes later, and that others may see the hike until then', () => {
  const offline = (saved: 'public' | 'private') =>
    editHikeNote({ shared: true, saved, online: false });
  expect(offline('public')).toContain('sent once you are back online.');
  expect(offline('public')).toContain('Until then others may still see it');
  expect(offline('private')).not.toContain('others');
});
