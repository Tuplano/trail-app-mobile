import { StyleSheet, Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { type ColorName, fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

// Headings use Baloo 2, the brand font; its tall letters need a looser line
// height than Inter and none of Inter's tight letter spacing.
const variants = StyleSheet.create({
  display: { fontFamily: fonts.display[700], fontSize: 32, lineHeight: 40, letterSpacing: -0.2 },
  title: { fontFamily: fonts.display[700], fontSize: 28, lineHeight: 36, letterSpacing: -0.1 },
  heading: { fontFamily: fonts.display[600], fontSize: 21, lineHeight: 28 },
  subheading: { fontFamily: fonts.sans[500], fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fonts.sans[400], fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.sans[600], fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.sans[400], fontSize: 13, lineHeight: 19 },
  label: { fontFamily: fonts.sans[400], fontSize: 12, lineHeight: 16 },
  mono: { fontFamily: fonts.mono[400], fontSize: 11, lineHeight: 14, letterSpacing: 0.88 },
});

export type TextVariant = keyof typeof variants;

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  color?: ColorName;
};

export function Text({ variant = 'body', color = 'text', style, ...rest }: TextProps) {
  const colors = useColors();
  return <RNText style={[variants[variant], { color: colors[color] }, style]} {...rest} />;
}
