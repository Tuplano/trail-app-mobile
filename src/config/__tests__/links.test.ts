import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { PRIVACY_POLICY_URL, SUPPORT_URL } from '../links';

const SITE = join(__dirname, '../../../site');
const PAGES = ['index.html', 'privacy/index.html', 'support/index.html'];

/** The file the host serves for a path: a folder serves its index.html. */
function served(path: string): string {
  const file = join(SITE, path);
  return existsSync(file) && statSync(file).isDirectory() ? join(file, 'index.html') : file;
}

describe('website links', () => {
  it('opens secure pages of one site', () => {
    const urls = [PRIVACY_POLICY_URL, SUPPORT_URL].map((url) => new URL(url));
    for (const url of urls) expect(url.protocol).toBe('https:');
    expect(urls[0].host).toBe(urls[1].host);
  });

  it.each([PRIVACY_POLICY_URL, SUPPORT_URL])('%s is a page in site/ with that address', (url) => {
    const file = served(new URL(url).pathname);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8')).toContain(`<link rel="canonical" href="${url}">`);
  });

  it.each(PAGES)('every internal link in %s leads somewhere', (page) => {
    const html = readFileSync(join(SITE, page), 'utf8');
    const links = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((link) => !/^(https?|mailto):/.test(link));
    expect(links.length).toBeGreaterThan(0);

    const broken = links.filter((link) => {
      const [path, id] = link.split('#');
      const file = path ? served(path) : join(SITE, page);
      return !existsSync(file) || (id && !readFileSync(file, 'utf8').includes(`id="${id}"`));
    });
    expect(broken).toEqual([]);
  });
});
