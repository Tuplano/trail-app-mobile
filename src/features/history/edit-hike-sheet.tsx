import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { sheetBottomPadding, useKeyboardOpen } from '@/components/ui/use-keyboard-open';
import { MAX_TITLE_LENGTH } from '@/db/hike-edits';
import type { Hike } from '@/db/hikes';
import { VisibilityPicker } from '@/features/posts/visibility-picker';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { useColors } from '@/theme/use-colors';

import { editHikeFromHistory } from './edit-hike';
import { editHikeNote } from './edit-hike-note';
import { hikeTitle } from './hike-summary';

/**
 * A finished hike's name and who can see it, in a sheet from the bottom. The
 * design has no way to edit a hike: this is the comments sheet's frame with
 * New post's "Who can see this" and the app's own field and buttons. Works
 * offline, like finishing a hike.
 */
export function EditHikeSheet({
  hike,
  shared,
  onClose,
}: {
  hike: Hike;
  shared: boolean;
  onClose: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const online = useSyncStatusStore((s) => s.online);
  const [title, setTitle] = useState(hike.title ?? '');
  const [visibility, setVisibility] = useState(hike.visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, because a second quick tap comes before the screen shows `busy`.
  const saving = useRef(false);

  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      await editHikeFromHistory(hike.id, { title, visibility });
      onClose();
    } catch (e) {
      console.warn('Could not save the changes to the hike', e);
      setError("Couldn't save the changes. Please try again.");
      setBusy(false);
      saving.current = false;
    }
  };

  const close = () => {
    if (!saving.current) onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      {/* The dim layer is behind everything, so no gap shows the screen undimmed. */}
      <KeyboardAvoidingView
        style={[styles.flex, { backgroundColor: colors.scrim }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable
          style={styles.flex}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close without saving"
        />
        <View
          style={[styles.sheet, { backgroundColor: colors.sheet, borderTopColor: colors.line }]}>
          <View style={[styles.grabber, { backgroundColor: colors.line3 }]} />
          {/* Scrolls only when the keyboard leaves too little room; Save works with one tap then. */}
          <ScrollView
            style={styles.scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.content,
              { paddingBottom: sheetBottomPadding(insets.bottom, keyboardOpen) },
            ]}>
            <Text variant="subheading" accessibilityRole="header">
              Edit hike
            </Text>
            <TextField
              label="Hike name"
              value={title}
              onChangeText={setTitle}
              // What it is called without a name.
              placeholder={hikeTitle({ title: null, startedAt: hike.startedAt })}
              maxLength={MAX_TITLE_LENGTH}
              returnKeyType="done"
              editable={!busy}
            />
            <VisibilityPicker value={visibility} onChange={setVisibility} disabled={busy} />
            <Text variant="small" color="muted2">
              {editHikeNote({ shared, saved: hike.visibility, online })}
            </Text>
            <FormError message={error} />
            <View style={styles.actions}>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={close}
                disabled={busy}
                style={styles.cancel}
              />
              <Button label="Save" onPress={save} loading={busy} style={styles.save} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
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
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  // The same 1 : 2 split as Discard and Save after finishing a hike.
  cancel: {
    flex: 1,
  },
  save: {
    flex: 2,
  },
});
