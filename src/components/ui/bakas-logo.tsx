import Svg, { Path } from 'react-native-svg';

import { useColors } from '@/theme/use-colors';

// The logo's shapes, traced from the brand SVG. The trail is a hole in the
// mountains (even-odd fill), so it always shows whatever is behind the logo.
const SUN =
  'M52.0 44.3 L51.3 43.5 L50.5 43.0 L49.7 42.5 L48.9 42.1 L48.1 41.9 L47.2 41.7 L46.3 41.7 L45.3 41.7 L44.4 42.0 L43.5 42.3 L42.9 42.6 L42.1 43.1 L41.4 43.8 L40.8 44.5 L40.2 45.2 L39.8 46.0 L43.7 51.9 L44.0 52.4 L44.5 52.8 L45.1 53.1 L45.6 53.2 L46.3 53.2 L46.8 53.1 L47.4 52.9 L47.9 52.5 L48.3 52.1 L48.6 51.6 Z';
const MOUNTAINS =
  'M34.7 78.1 L35.0 78.1 L35.2 78.0 L35.4 77.8 L35.5 77.5 L35.6 75.4 L35.8 74.2 L36.1 72.9 L36.6 71.5 L36.9 70.8 L37.7 69.7 L38.2 69.1 L39.0 68.3 L39.9 67.7 L40.8 67.1 L41.7 66.7 L43.0 66.2 L44.2 65.8 L45.8 65.4 L51.2 64.1 L51.5 64.0 L51.7 63.7 L51.8 63.4 L51.7 63.0 L51.4 62.4 L50.8 61.4 L49.5 59.8 L47.0 56.9 L46.2 55.9 L46.7 55.5 L47.6 56.2 L51.9 59.1 L53.2 60.0 L54.2 60.9 L55.1 61.8 L55.8 62.8 L56.3 63.7 L56.5 64.5 L56.6 65.3 L56.6 65.7 L56.4 66.6 L56.0 67.5 L55.3 68.5 L54.5 69.4 L53.6 70.1 L52.4 71.0 L49.1 73.3 L48.7 73.7 L48.5 73.9 L48.4 74.4 L48.5 74.7 L49.0 75.4 L50.8 77.8 L51.1 78.0 L51.5 78.1 L88.3 78.1 L88.8 78.1 L89.1 78.0 L89.5 77.8 L89.9 77.5 L90.1 77.3 L90.3 76.9 L90.4 76.5 L90.5 76.1 L90.5 75.7 L90.4 75.3 L80.4 42.5 L80.3 42.2 L79.9 41.7 L79.6 41.4 L79.2 41.2 L78.7 41.1 L78.4 41.1 L78.0 41.2 L77.5 41.4 L77.2 41.6 L76.8 42.0 L75.9 43.4 L75.7 43.6 L75.3 43.9 L75.0 44.1 L74.6 44.2 L74.2 44.2 L73.8 44.1 L73.5 43.9 L73.1 43.7 L72.8 43.4 L72.6 43.0 L65.0 25.4 L64.6 24.8 L64.3 24.4 L63.8 24.1 L63.3 23.9 L62.9 23.9 L62.1 23.9 L61.7 24.1 L61.2 24.4 L60.8 24.8 L60.6 25.2 L48.4 51.5 L48.1 51.9 L47.7 52.3 L47.3 52.7 L46.8 52.9 L46.2 53.0 L45.7 52.9 L45.1 52.8 L44.7 52.6 L44.2 52.2 L43.9 51.8 L37.7 42.2 L37.3 41.8 L36.9 41.5 L36.5 41.2 L35.9 41.1 L35.3 41.0 L34.9 41.1 L34.2 41.4 L33.9 41.6 L33.5 41.9 L33.2 42.5 L22.8 62.5 L22.6 62.9 L22.3 63.1 L22.0 63.3 L21.7 63.5 L21.3 63.5 L20.9 63.5 L20.5 63.4 L20.2 63.3 L19.9 63.0 L18.6 61.4 L18.3 61.1 L17.8 60.8 L17.5 60.6 L17.1 60.6 L16.6 60.6 L16.0 60.7 L15.7 60.9 L15.4 61.1 L15.1 61.5 L14.8 62.0 L9.7 75.2 L9.5 75.7 L9.5 76.1 L9.6 76.7 L9.9 77.2 L10.1 77.5 L10.5 77.8 L10.8 78.0 L11.2 78.1 L11.6 78.1 Z';

// The artwork's bounds, so the logo fills its box with no margin.
const VIEW_W = 83;
const VIEW_H = 56.2;

/**
 * The Bakas logo: mountains with a coral sun and a trail cut through them.
 * The mountains are peach on the dark theme and plum on the light one, as
 * the brand sheet pairs them.
 */
export function BakasLogo({ width = 48 }: { width?: number }) {
  const colors = useColors();
  return (
    <Svg
      width={width}
      height={(width * VIEW_H) / VIEW_W}
      viewBox={`8.5 22.9 ${VIEW_W} ${VIEW_H}`}
      accessibilityLabel="Bakas logo">
      <Path d={SUN} fill={colors.accent} />
      <Path d={MOUNTAINS} fill={colors.text} fillRule="evenodd" />
    </Svg>
  );
}
