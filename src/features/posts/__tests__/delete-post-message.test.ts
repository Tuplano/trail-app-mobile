import { deletePostMessage } from '../delete-post-message';

const STAYS = 'The hike stays in History, and you can share it again.';
const HIDDEN =
  'The hike stays in History and becomes “Only me”. You can share it again and choose who sees it.';
const hikeOnPhone = true;

it('says what goes with the post, and that the hike stays but is hidden', () => {
  for (const visibility of ['public', 'followers'] as const) {
    expect(deletePostMessage({ onServer: true, hikeOnPhone, visibility, online: true })).toBe(
      `The post is deleted with its photos, likes and comments, and can't be brought back. ${HIDDEN}`,
    );
  }
});

it('only says the hike becomes “Only me” when it does', () => {
  const message = (onPhone: boolean, visibility: 'public' | 'private') =>
    deletePostMessage({ onServer: true, hikeOnPhone: onPhone, visibility, online: true });
  for (const text of [message(false, 'public'), message(true, 'private')]) {
    expect(text).toContain(STAYS);
    expect(text).not.toContain('Only me');
  }
});

it("doesn't mention likes for a post that isn't uploaded, or others who can't see it", () => {
  expect(deletePostMessage({ onServer: false, hikeOnPhone, visibility: 'public', online: false })).toBe(
    `The post, which isn't uploaded yet, is deleted with its photos and can't be brought back. ${HIDDEN}`,
  );
});

it('warns offline that others may still see it, only if they could', () => {
  const offline = (visibility: 'public' | 'private') =>
    deletePostMessage({ onServer: true, hikeOnPhone, visibility, online: false });
  expect(offline('public')).toContain('Others may still see it until this phone is back online.');
  expect(offline('private')).not.toContain('Others');
  expect(
    deletePostMessage({ onServer: true, hikeOnPhone, visibility: 'public', online: null }),
  ).not.toContain('Others');
});
