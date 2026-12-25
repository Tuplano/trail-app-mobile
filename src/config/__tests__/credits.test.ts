import { DATA_CREDITS } from '../credits';

const words = DATA_CREDITS.map((group) => group.text).join('\n');

describe('DATA_CREDITS', () => {
  it("has the Copernicus licence's own words", () => {
    expect(words).toContain(
      'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved',
    );
    expect(words).toContain(
      'The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30',
    );
  });

  it('names OpenStreetMap contributors', () => {
    expect(words).toContain('© OpenStreetMap contributors');
  });

  it('links only to secure pages', () => {
    for (const { links } of DATA_CREDITS) {
      expect(links.length).toBeGreaterThan(0);
      for (const { url } of links) expect(url).toMatch(/^https:\/\//);
    }
  });
});
