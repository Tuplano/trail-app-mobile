import { sheetBottomPadding } from '../use-keyboard-open';

describe('sheetBottomPadding', () => {
  it('keeps clear of the home bar while the keyboard is away', () => {
    expect(sheetBottomPadding(34, false)).toBe(44);
  });

  it('keeps a minimum on phones without a home bar', () => {
    expect(sheetBottomPadding(0, false)).toBe(24);
  });

  it('leaves only a small gap above the keyboard', () => {
    expect(sheetBottomPadding(34, true)).toBe(10);
    expect(sheetBottomPadding(0, true)).toBe(10);
  });
});
