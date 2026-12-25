import type { CarouselPhoto } from './photo-carousel';

export type ViewablePhoto = { key: string; uri: string };

/**
 * What the full-screen viewer shows after a tap on the carousel: photos still
 * processing are left out, so the tapped photo's place has to be counted again.
 */
export function viewablePhotos(
  photos: readonly CarouselPhoto[],
  tapped: number,
): { photos: ViewablePhoto[]; startIndex: number } {
  const ready = (photo: CarouselPhoto): photo is ViewablePhoto => photo.uri !== null;
  return {
    photos: photos.filter(ready),
    startIndex: photos.slice(0, tapped).filter(ready).length,
  };
}
