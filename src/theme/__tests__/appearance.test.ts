import { colorSchemeFor } from '../appearance';

describe('colorSchemeFor', () => {
  it('forces the theme the hiker picked', () => {
    expect(colorSchemeFor('dark')).toBe('dark');
    expect(colorSchemeFor('light')).toBe('light');
  });

  it("follows the phone's setting for System", () => {
    expect(colorSchemeFor('system')).toBe('unspecified');
  });
});
