import { MOUNTAIN, placeTrail } from '../trail-path';

const area = { x: 40, y: 50, width: 120, height: 60 };

it('draws the trail as large as it goes in the area, centered, in proportion', () => {
  const placed = placeTrail(
    [
      [0, 0],
      [100, 50],
    ],
    area,
  )!;
  expect(placed).toEqual({
    d: 'M40 50 L160 110',
    start: { x: 40, y: 50 },
    end: { x: 160, y: 110 },
    far: { x: 160, y: 110 },
  });
  // A square trail fills the height and sits in the middle of the width.
  expect(
    placeTrail(
      [
        [0, 0],
        [10, 10],
      ],
      area,
    )!.d,
  ).toBe('M70 50 L130 110');
});

it('finds the top of a climb that comes back down the same way', () => {
  const placed = placeTrail(
    [
      [0, 100],
      [40, 60],
      [100, 0],
      [40, 60],
      [0, 100],
    ],
    { x: 0, y: 0, width: 100, height: 100 },
  )!;
  expect(placed.far).toEqual({ x: 100, y: 0 });
  expect(placed.end).toEqual(placed.start);
});

it('keeps a straight trail on the middle line', () => {
  expect(
    placeTrail(
      [
        [0, 50],
        [100, 50],
      ],
      area,
    )!.d,
  ).toBe('M40 80 L160 80');
  expect(
    placeTrail(
      [
        [50, 0],
        [50, 100],
      ],
      area,
    )!.d,
  ).toBe('M100 50 L100 110');
});

it('draws nothing when there is no shape to draw', () => {
  expect(placeTrail(null, area)).toBeNull();
  expect(placeTrail(undefined, area)).toBeNull();
  expect(placeTrail([[1, 1]], area)).toBeNull();
  expect(
    placeTrail(
      [
        [1, 1],
        [1, 1],
      ],
      area,
    ),
  ).toBeNull();
});

it('has a mountain to draw instead', () => {
  expect(placeTrail(MOUNTAIN, area)).not.toBeNull();
});
