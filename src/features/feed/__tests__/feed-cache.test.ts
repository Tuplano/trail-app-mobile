import {
  canDeleteComment,
  commentButton,
  feedPosts,
  type FeedPost,
  hasComment,
  hasProcessingPhotos,
  unsentNotInFeed,
  withHikeEdit,
  withLike,
  withOneCommentLess,
  withOneMoreComment,
  withoutComment,
  withoutHike,
} from '../feed-cache';

const post = (id: string, likeCount = 3, likedByMe = false): FeedPost =>
  ({ id, likeCount, likedByMe, commentCount: 1 }) as FeedPost;

const feed = (...pages: FeedPost[][]) => ({
  pages: pages.map((items, i) => ({ items, nextCursor: i < pages.length - 1 ? `c${i}` : null })),
  pageParams: pages.map((_, i) => (i === 0 ? null : `c${i - 1}`)),
});

describe('withLike', () => {
  it('turns the heart on and counts one more, before the server answers', () => {
    const after = withLike(feed([post('a'), post('b')]), 'b', true);
    expect(feedPosts(after)).toEqual([post('a'), post('b', 4, true)]);
  });

  it('counts one less when unliking', () => {
    const after = withLike(feed([post('a', 4, true)]), 'a', false);
    expect(feedPosts(after)[0]).toMatchObject({ likedByMe: false, likeCount: 3 });
  });

  it("doesn't count twice when it's already liked", () => {
    const after = withLike(feed([post('a', 4, true)]), 'a', true);
    expect(feedPosts(after)[0].likeCount).toBe(4);
  });

  it("takes the server's count once it answers", () => {
    const after = withLike(feed([post('a')]), 'a', true, 10);
    expect(feedPosts(after)[0]).toMatchObject({ likedByMe: true, likeCount: 10 });
  });

  it('finds the post on a later page and leaves other pages as they were', () => {
    const before = feed([post('a')], [post('b')]);
    const after = withLike(before, 'b', true);
    expect(after.pages[0]).toBe(before.pages[0]);
    expect(after.pages[1].items[0].likedByMe).toBe(true);
  });
});

describe('withOneMoreComment', () => {
  it('adds one to the post’s comment count', () => {
    expect(feedPosts(withOneMoreComment(feed([post('a')]), 'a'))[0].commentCount).toBe(2);
  });
});

describe('withOneCommentLess', () => {
  it('takes one off the post’s comment count, never below 0', () => {
    const once = withOneCommentLess(feed([post('a'), post('b')]), 'a');
    expect(feedPosts(once).map((p) => p.commentCount)).toEqual([0, 1]);
    expect(feedPosts(withOneCommentLess(once, 'a'))[0].commentCount).toBe(0);
  });
});

describe('withoutComment', () => {
  it('drops only that comment and leaves other pages as they were', () => {
    const page = (...ids: string[]) => ({ items: ids.map((id) => ({ id })), nextCursor: null });
    const before = { pages: [page('a'), page('b', 'c')], pageParams: [null, 'x'] } as never;
    const after = withoutComment(before, 'b');
    expect(after.pages.map((p) => p.items.map((c) => c.id))).toEqual([['a'], ['c']]);
    expect(hasComment(before, 'b')).toBe(true);
    expect(hasComment(after, 'b')).toBe(false);
    expect(hasComment(undefined, 'b')).toBe(false);
  });
});

describe('canDeleteComment', () => {
  const by = (id: string) => ({ author: { id } }) as never;
  it('is for your own comments, and for all of them under your own post', () => {
    expect(canDeleteComment(by('me'), 'someone', 'me')).toBe(true);
    expect(canDeleteComment(by('someone'), 'me', 'me')).toBe(true);
    expect(canDeleteComment(by('someone'), 'another', 'me')).toBe(false);
    expect(canDeleteComment(by('someone'), 'another', undefined)).toBe(false);
  });
});

describe('withHikeEdit', () => {
  it("changes the hike on its post and nothing else", () => {
    const of = (id: string, hikeId: string) =>
      ({ ...post(id), hike: { id: hikeId, title: 'Old', distanceM: 5 } }) as FeedPost;
    const before = feed([of('a', 'h1')], [of('b', 'h2')]);
    const after = withHikeEdit(before, 'h2', { title: null, visibility: 'private' });
    expect(after.pages[0]).toBe(before.pages[0]);
    expect(after.pages[1].items[0]).toEqual({
      ...of('b', 'h2'),
      hike: { id: 'h2', title: null, visibility: 'private', distanceM: 5 },
    });
  });
});

describe('withoutHike', () => {
  it("drops the deleted hike's post and leaves other pages as they were", () => {
    const of = (id: string, hikeId: string) => ({ ...post(id), hike: { id: hikeId } }) as FeedPost;
    const before = feed([of('a', 'h1')], [of('b', 'h2'), of('c', 'h3')]);
    const after = withoutHike(before, 'h2');
    expect(feedPosts(after).map((p) => p.id)).toEqual(['a', 'c']);
    expect(after.pages[0]).toBe(before.pages[0]);
  });
});

describe('feedPosts', () => {
  it('lists the posts of every page in order', () => {
    expect(feedPosts(feed([post('a'), post('b')], [post('c')])).map((p) => p.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('shows a post once when new posts pushed it onto the next page too', () => {
    expect(
      feedPosts(feed([post('a'), post('b')], [post('b'), post('c')])).map((p) => p.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('is empty before the first page arrives', () => {
    expect(feedPosts(undefined)).toEqual([]);
  });
});

describe('hasProcessingPhotos', () => {
  let n = 0;
  const withPhotos = (...statuses: ('pending' | 'ready' | 'failed')[]) =>
    ({ ...post(`p${n++}`), photos: statuses.map((status) => ({ status })) }) as FeedPost;

  it('is true while any photo is still being resized', () => {
    expect(hasProcessingPhotos(feed([withPhotos('ready')], [withPhotos('ready', 'pending')]))).toBe(
      true,
    );
  });

  it('is false once every photo is ready or failed, or with none', () => {
    expect(hasProcessingPhotos(feed([withPhotos('ready', 'failed'), withPhotos()]))).toBe(false);
    expect(hasProcessingPhotos(undefined)).toBe(false);
  });
});

describe('unsentNotInFeed', () => {
  it('drops a queued post the feed already has, keeping the rest in order', () => {
    const unsent = [{ id: 'q3' }, { id: 'q2' }, { id: 'q1' }];
    expect(unsentNotInFeed(unsent, ['q2', 'other'])).toEqual([{ id: 'q3' }, { id: 'q1' }]);
  });

  it('keeps everything while the feed has none of them', () => {
    const unsent = [{ id: 'q1' }];
    expect(unsentNotInFeed(unsent, [])).toEqual(unsent);
  });
});

describe('commentButton', () => {
  const by = (id: string) => ({ author: { id } }) as Parameters<typeof commentButton>[0];

  it('is the bin on your own comment and the menu on anyone else’s', () => {
    expect(commentButton(by('me'), 'me')).toBe('bin');
    expect(commentButton(by('someone'), 'me')).toBe('menu');
  });

  it('is nothing while it is unknown who you are', () => {
    expect(commentButton(by('someone'), undefined)).toBeNull();
  });
});
