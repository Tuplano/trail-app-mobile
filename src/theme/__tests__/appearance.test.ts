import { resolveScheme, systemSchemeOverride } from '../appearance';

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

describe('systemSchemeOverride', () => {
  it('tells the iPhone the picked theme', () => {
    expect(systemSchemeOverride('ios', 'light')).toBe('light');
    expect(systemSchemeOverride('ios', 'dark')).toBe('dark');
  });

  it("hands the iPhone back to the phone's own setting for System", () => {
    expect(systemSchemeOverride('ios', 'system')).toBe('unspecified');
  });

  it('never tells Android anything', () => {
    expect(systemSchemeOverride('android', 'light')).toBeNull();
    expect(systemSchemeOverride('android', 'dark')).toBeNull();
    expect(systemSchemeOverride('android', 'system')).toBeNull();
  });
});
