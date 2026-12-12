import { type Ref, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
} from 'react-native';

import { fonts, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Eye, EyeSlash } from './icons';
import { Text } from './text';

type TextFieldProps = TextInputProps & {
  label: string;
  error?: string;
  /** Lets a form move focus to this field (e.g. "next" on the keyboard). */
  ref?: Ref<TextInputInstance>;
};

/**
 * A labelled text input. A password field (`secureTextEntry`) gets an eye
 * button that shows what was typed, so a typo can be spotted before sending.
 */
export function TextField({ label, error, style, secureTextEntry, ...rest }: TextFieldProps) {
  const colors = useColors();
  const [revealed, setRevealed] = useState(false);
  const isPassword = !!secureTextEntry;
  const RevealIcon = revealed ? EyeSlash : Eye;

  return (
    <View style={styles.wrapper}>
      <Text variant="label" color="muted">
        {label}
      </Text>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.faint}
          selectionColor={colors.accent}
          secureTextEntry={isPassword && !revealed}
          // A shown password must not be auto-corrected or capitalised.
          {...(isPassword && { autoCapitalize: 'none', autoCorrect: false, spellCheck: false })}
          style={[
            styles.input,
            isPassword && styles.inputWithButton,
            {
              borderColor: error ? colors.err : colors.line,
              backgroundColor: colors.surface,
              color: colors.text,
            },
            style,
          ]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setRevealed((r) => !r)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={4}
            style={styles.revealButton}>
            <RevealIcon size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="label" color="err">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  input: {
    height: 50,
    paddingHorizontal: 14,
    borderRadius: radius.input,
    borderWidth: 1,
    fontFamily: fonts.sans[400],
    fontSize: 15,
  },
  // Keeps typed text clear of the eye button.
  inputWithButton: {
    paddingRight: 50,
  },
  revealButton: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
