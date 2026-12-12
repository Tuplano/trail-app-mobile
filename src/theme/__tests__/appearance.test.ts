import { colorSchemeFor, resolveScheme } from '../appearance';

describe('colorSchemeFor', () => {
  it('forces the theme the hiker picked', () => {
    expect(colorSchemeFor('dark')).toBe('dark');
    expect(colorSchemeFor('light')).toBe('light');
  });

  it("follows the phone's setting for System", () => {
    expect(colorSchemeFor('system')).toBe('unspecified');
  });
});

describe('resolveScheme', () => {
  it('uses a picked theme whatever the phone reports', () => {
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it("follows the phone for System, and is dark when the phone doesn't say", () => {
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('dark');
  });
});
