import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { X } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { fonts, palettes } from '@/theme/tokens';

import type { ViewablePhoto } from './viewable-photos';

/** A photo looks best on black, so the viewer is dark in both themes. */
const viewerColors = palettes.dark;

/**
 * A post's photos full screen: swipe between them, close with the X or
 * Android's back button. On an iPhone they pinch to zoom; Android's ScrollView
 * can't zoom, so there a photo is only shown larger.
 */
export function PhotoViewer({
  photos,
  startIndex,
  onClose,
}: {
  photos: readonly ViewablePhoto[];
  startIndex: number;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex);

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <StatusBar style="light" />
      <View
        accessibilityViewIsModal
        style={[styles.flex, { backgroundColor: viewerColors.bgDeep }]}>
        <FlatList
          data={photos}
          keyExtractor={(photo) => photo.key}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={startIndex}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item, index: i }) => (
            <ScrollView
              style={{ width, height }}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent
              contentInsetAdjustmentBehavior="never"
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}>
              <Image
                source={{ uri: item.uri }}
                style={{ width, height }}
                contentFit="contain"
                accessible
                accessibilityLabel={`Photo ${i + 1} of ${photos.length}`}
              />
            </ScrollView>
          )}
        />
        <View pointerEvents="box-none" style={[styles.bar, { top: insets.top + 8 }]}>
          {photos.length > 1 && (
            <View pointerEvents="none" style={styles.count}>
              <Text style={[styles.countText, { color: viewerColors.text2 }]}>
                {index + 1} / {photos.length}
              </Text>
            </View>
          )}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[styles.close, { backgroundColor: viewerColors.glass }]}>
            <X size={20} color={viewerColors.text} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  bar: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  // Centred on the screen, whatever the close button's width.
  count: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  countText: {
    fontFamily: fonts.mono[400],
    fontSize: 13,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
