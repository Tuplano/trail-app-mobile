/**
 * Whether the web view may open this address: only the replay's own page,
 * which is a file inside the app, or in development comes from Metro. The
 * page has no links, so anything else is a mistake or worse.
 */
export function isReplayPage(url: string, development: boolean = __DEV__): boolean {
  if (url === 'about:blank' || url.startsWith('file://')) return true;
  return development && /^http:\/\/[^/?#@]+\/_expo\/@dom\//.test(url);
}
