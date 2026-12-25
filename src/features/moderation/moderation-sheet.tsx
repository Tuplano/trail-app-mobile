import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorMessage, goneMessage, NO_SIGNAL_MESSAGE } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Flag, Prohibit, Trash } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { sheetBottomPadding, useKeyboardOpen } from '@/components/ui/use-keyboard-open';
import { SettingsRow } from '@/features/settings/settings-row';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { blockPerson, sendReport } from './moderation-api';
import {
  blockQuestion,
  MAX_REPORT_NOTE_LENGTH,
  type ModerationTarget,
  REPORT_REASONS,
  reportLabel,
  type ReportReason,
  targetTitle,
} from './moderation-rules';
import { ReasonPicker } from './reason-picker';

type Props = {
  target: ModerationTarget;
  onClose: () => void;
  /** After blocking, once their things are off the screen. Called instead of onClose. */
  onBlocked: (userId: string) => void;
  /** Someone's comment under your own post can be deleted here too. */
  onDelete?: () => void;
};

/**
 * What the "⋯" on someone else's post, comment or profile opens: report it, or
 * block the person. Reporting goes on in the same sheet (why, then thanks).
 * Not in the design: the comments sheet's frame with the settings' rows and
 * the app's own field and buttons. Both need signal: offline it says so.
 */
export function ModerationSheet(props: Props) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!busy) props.onClose();
      }}
      statusBarTranslucent>
      <ModerationPanel {...props} busy={busy} setBusy={setBusy} />
    </Modal>
  );
}

/**
 * The sheet without its own window. The comments are a window already, and
 * iOS won't reliably open a second one on top of it, so there this lies over
 * the comments inside the same window. Whoever shows it keeps `busy`, to not
 * close it with the back button while something is being sent.
 */
export function ModerationPanel({
  target,
  onClose,
  onBlocked,
  onDelete,
  busy,
  setBusy,
}: Props & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const online = useSyncStatusStore((s) => s.online) !== false;
  const [step, setStep] = useState<'menu' | 'report' | 'sent'>('menu');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  // A ref, because a second quick tap comes before the screen shows `busy`.
  const working = useRef(false);
  const { person } = target;

  /** Runs one request at a time, and shows what went wrong. */
  const run = async (work: () => Promise<void>) => {
    if (working.current) return;
    if (!online) {
      setError(NO_SIGNAL_MESSAGE);
      return;
    }
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(goneMessage(e) ?? errorMessage(e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const send = () => {
    if (!reason) return;
    void run(async () => {
      await sendReport(target, reason, note);
      setStep('sent');
    });
  };

  const block = () =>
    run(async () => {
      if (await blockPerson(person.id)) onBlocked(person.id);
    });

  const confirmBlock = () => {
    const { title, body } = blockQuestion(person.name);
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void block() },
    ]);
  };

  const close = () => {
    if (!working.current) onClose();
  };

  return (
    <KeyboardAvoidingView
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
      accessibilityViewIsModal
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Pressable
        style={styles.flex}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Close"
      />
      <View style={[styles.sheet, { backgroundColor: colors.sheet, borderTopColor: colors.line }]}>
        <View style={[styles.grabber, { backgroundColor: colors.line3 }]} />
        {/* Scrolls only when the keyboard leaves too little room; Send works with one tap then. */}
        <ScrollView
          style={styles.scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: sheetBottomPadding(insets.bottom, keyboardOpen) },
          ]}>
          {step === 'menu' && (
            <>
              <Text variant="subheading" accessibilityRole="header">
                {targetTitle(target)}
              </Text>
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.line2 },
                ]}>
                <SettingsRow
                  icon={Flag}
                  label={reportLabel(target)}
                  disabled={busy}
                  onPress={() => {
                    setError(null);
                    setStep('report');
                  }}
                />
                <SettingsRow
                  icon={Prohibit}
                  label={`Block ${person.name}`}
                  color="err"
                  disabled={busy}
                  onPress={confirmBlock}
                  right={busy && <ActivityIndicator size="small" color={colors.err} />}
                  last={!onDelete}
                />
                {onDelete && (
                  <SettingsRow
                    icon={Trash}
                    label="Delete comment"
                    color="err"
                    disabled={busy}
                    onPress={onDelete}
                    last
                  />
                )}
              </View>
              <FormError message={error} />
              <Button label="Cancel" variant="secondary" onPress={close} disabled={busy} />
            </>
          )}

          {step === 'report' && (
            <>
              <Text variant="subheading" accessibilityRole="header">
                {reportLabel(target)}
              </Text>
              <ReasonPicker
                options={REPORT_REASONS}
                value={reason}
                onChange={setReason}
                disabled={busy}
              />
              <TextField
                label="Anything to add? (optional)"
                value={note}
                onChangeText={setNote}
                multiline
                maxLength={MAX_REPORT_NOTE_LENGTH}
                editable={!busy}
                textAlignVertical="top"
                style={styles.note}
              />
              <FormError message={error} />
              <View style={styles.actions}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  onPress={close}
                  disabled={busy}
                  style={styles.cancel}
                />
                <Button
                  label="Send"
                  onPress={send}
                  disabled={!reason}
                  loading={busy}
                  style={styles.send}
                />
              </View>
            </>
          )}

          {step === 'sent' && (
            <>
              <View accessibilityLiveRegion="polite" style={styles.thanks}>
                <Text variant="subheading" accessibilityRole="header">
                  Thanks for reporting this
                </Text>
                <Text variant="small" color="muted2">
                  The developer of Bakas will look at it. {person.name} isn&apos;t told.
                </Text>
              </View>
              <FormError message={error} />
              <Button label="Done" onPress={close} disabled={busy} />
              <Button
                label={`Block ${person.name}`}
                variant="danger"
                onPress={confirmBlock}
                loading={busy}
              />
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    marginBottom: 4,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  content: {
    gap: 16,
    paddingTop: 8,
    paddingHorizontal: 18,
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  // Tall like New post's caption, instead of one line.
  note: {
    height: 92,
    paddingVertical: 12,
  },
  thanks: {
    gap: 6,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  // The same 1 : 2 split as Cancel and Save when editing a hike.
  cancel: {
    flex: 1,
  },
  send: {
    flex: 2,
  },
});
