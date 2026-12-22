import { deletePostMessage } from '../delete-post-message';

const STAYS = 'The hike stays in History, and you can share it again.';

it('says what goes with the post and that the hike stays', () => {
  expect(deletePostMessage({ onServer: true, visibility: 'public', online: true })).toBe(
    `The post is deleted with its photos, likes and comments, and can't be brought back. ${STAYS}`,
  );
});

it("doesn't mention likes for a post that isn't uploaded, or others who can't see it", () => {
  expect(deletePostMessage({ onServer: false, visibility: 'public', online: false })).toBe(
    `The post, which isn't uploaded yet, is deleted with its photos and can't be brought back. ${STAYS}`,
  );
});

it('warns offline that others may still see it, only if they could', () => {
  const offline = (visibility: 'public' | 'private') =>
    deletePostMessage({ onServer: true, visibility, online: false });
  expect(offline('public')).toContain('Others may still see it until this phone is back online.');
  expect(offline('private')).not.toContain('Others');
  expect(deletePostMessage({ onServer: true, visibility: 'public', online: null })).not.toContain(
    'Others',
  );
});
