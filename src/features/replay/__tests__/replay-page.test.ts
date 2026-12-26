import { isReplayPage, mapPageProps } from '../replay-page';

describe('isReplayPage', () => {
  it("lets the app's own page open", () => {
    expect(isReplayPage('file:///android_asset/www.bundle/abc.html', false)).toBe(true);
    expect(isReplayPage('about:blank', false)).toBe(true);
  });

  it('allows the development server only in development', () => {
    const metro = 'http://192.168.1.20:8081/_expo/@dom/replay-map-3d.tsx?file=x';
    expect(isReplayPage(metro, true)).toBe(true);
    expect(isReplayPage(metro, false)).toBe(false);
  });

  it('refuses everything else', () => {
    for (const url of [
      'https://openfreemap.org',
      'https://evil.example/_expo/@dom/x',
      'http://evil.example/?/_expo/@dom/x',
      'intent://x',
      'javascript:alert(1)',
    ]) {
      expect(isReplayPage(url, true)).toBe(false);
    }
  });
});

describe('mapPageProps', () => {
  it('reports a page that crashed or did not load, on both systems', () => {
    const onFail = jest.fn();
    const props = mapPageProps(onFail);
    props.onError?.({} as never);
    props.onRenderProcessGone?.({} as never);
    props.onContentProcessDidTerminate?.({} as never);
    expect(onFail).toHaveBeenCalledTimes(3);
  });
});
