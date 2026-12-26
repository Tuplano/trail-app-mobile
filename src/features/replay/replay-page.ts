import type { DOMProps } from 'expo/dom';

import { replayPalette } from './replay-colors';

/**
 * Whether the web view may open this address: only the replay's or the 3D
 * view's own page, which is a file inside the app, or in development comes
 * from Metro. The page has no links, so anything else is a mistake or worse.
 */
export function isReplayPage(url: string, development: boolean = __DEV__): boolean {
  if (url === 'about:blank' || url.startsWith('file://')) return true;
  return development && /^http:\/\/[^/?#@]+\/_expo\/@dom\//.test(url);
}

/** How the web view of a 3D map is set up: it shows the app's own page and opens nothing else. */
export function mapPageProps(onFail: (why: string) => void): DOMProps {
  return {
    // This web view, unlike Expo's own, can be told what it may open and
    // says when its page crashed.
    useExpoDOMWebView: false,
    style: { flex: 1, backgroundColor: replayPalette.bg },
    scrollEnabled: false,
    overScrollMode: 'never',
    setSupportMultipleWindows: false,
    thirdPartyCookiesEnabled: false,
    onShouldStartLoadWithRequest: ({ url }) => isReplayPage(url),
    onError: () => onFail('The page did not load'),
    onRenderProcessGone: () => onFail('The page crashed'),
    onContentProcessDidTerminate: () => onFail('The page crashed'),
  };
}
