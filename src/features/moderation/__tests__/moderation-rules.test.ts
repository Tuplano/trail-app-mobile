import {
  blockQuestion,
  type ModerationTarget,
  reportBody,
  reportLabel,
  targetTitle,
  unblockQuestion,
} from '../moderation-rules';

const target = (kind: ModerationTarget['kind']): ModerationTarget => ({
  kind,
  id: 'x1',
  person: { id: 'u1', name: 'Jonas Berg' },
});

it('names what is reported', () => {
  expect((['post', 'comment', 'user'] as const).map((k) => reportLabel(target(k)))).toEqual([
    'Report post',
    'Report comment',
    'Report Jonas Berg',
  ]);
  expect((['post', 'comment', 'user'] as const).map((k) => targetTitle(target(k)))).toEqual([
    "Jonas Berg's post",
    "Jonas Berg's comment",
    'Jonas Berg',
  ]);
});

it('sends the reason, and the note only if there is one', () => {
  expect(reportBody(target('post'), 'spam', '  \n ')).toEqual({
    kind: 'post',
    targetId: 'x1',
    reason: 'spam',
  });
  expect(reportBody(target('user'), 'other', ' Look at this ')).toEqual({
    kind: 'user',
    targetId: 'x1',
    reason: 'other',
    note: 'Look at this',
  });
});

it('says before blocking what happens, that it is quiet, and how to undo it', () => {
  const { title, body } = blockQuestion('Jonas Berg');
  expect(title).toBe('Block Jonas Berg?');
  expect(body).toMatch(/hikes, posts and comments/);
  expect(body).toMatch(/stop following each other/);
  expect(body).toMatch(/aren't told/);
  expect(body).toMatch(/Settings/);
});

it('says before unblocking that follows do not come back', () => {
  expect(unblockQuestion('Jonas Berg').body).toMatch(/won't follow each other/);
});
