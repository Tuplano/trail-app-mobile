import { viewablePhotos } from '../viewable-photos';

const photo = (key: string, uri: string | null = `file:///${key}.jpg`) => ({ key, uri });

describe('viewablePhotos', () => {
  it('opens on the tapped photo', () => {
    const { photos, startIndex } = viewablePhotos([photo('a'), photo('b'), photo('c')], 2);
    expect(photos.map((p) => p.key)).toEqual(['a', 'b', 'c']);
    expect(startIndex).toBe(2);
  });

  it('leaves out photos still processing and keeps the tapped one', () => {
    const { photos, startIndex } = viewablePhotos(
      [photo('a', null), photo('b'), photo('c', null), photo('d')],
      3,
    );
    expect(photos.map((p) => p.key)).toEqual(['b', 'd']);
    expect(photos[startIndex].key).toBe('d');
  });
});
