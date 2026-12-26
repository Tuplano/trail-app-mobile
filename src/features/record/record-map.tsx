import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardTop } from '@/components/ui/use-keyboard-open';
import type { PathPoint } from '@/db/track-points';
import { MapSearch } from '@/features/map-search/map-search';
import { listHeight, type Place } from '@/features/map-search/place-search';

import type { Here } from './gps-fix';
import { BELOW_SEARCH, MapChips } from './map-chips';
import { SwitchMap, type SwitchMapRef } from './switch-map';
import type { MapSwitchControls } from './use-map-switch';

/**
 * Record's large map with all that floats over it: the chips, the buttons and
 * the place search. A searched place stays marked until the search is cleared
 * or closed, or the hiker goes back to where they are. Nothing here touches
 * the recording.
 */
export function RecordMap({
  maps,
  path,
  live,
  recording,
  here,
  accuracyM,
  offline,
  bottomInset,
  onShowStats,
}: {
  maps: MapSwitchControls;
  path: readonly PathPoint[];
  /** False after Finish: then the map only shows the hike. */
  live: boolean;
  recording: boolean;
  here: Here | null;
  accuracyM: number | null;
  offline: boolean;
  /** How far the panel below reaches over the map. */
  bottomInset: number;
  onShowStats: () => void;
}) {
  const insets = useSafeAreaInsets();
  const keyboardTop = useKeyboardTop();
  const map = useRef<SwitchMapRef>(null);
  const [mapHeight, setMapHeight] = useState(0);
  const [searching, setSearching] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);

  const closeSearch = () => {
    setSearching(false);
    setListOpen(false);
    setPlace(null);
  };
  // Finished: the next hike starts without the last one's search.
  if (!live && (searching || place)) closeSearch();

  return (
    <View
      style={[styles.area, live && styles.roomy]}
      onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
      <SwitchMap
        ref={map}
        maps={maps}
        path={path}
        live={live}
        recording={recording}
        here={here}
        place={place}
        onRecenter={closeSearch}
        bottomInset={bottomInset}
      />
      {!listOpen && (
        <MapChips
          accuracyM={accuracyM}
          heightM={maps.heightM}
          offline={offline}
          note={maps.note}
          in3D={maps.in3D}
          searching={searching}
          bottomInset={bottomInset}
          onShowStats={onShowStats}
          onSearch={live ? () => setSearching(true) : undefined}
          onSwitch={live ? maps.toggle : undefined}
        />
      )}
      {searching && (
        <MapSearch
          autoFocus
          getNear={() => map.current?.center() ?? null}
          onPick={(picked) => {
            setPlace(picked);
            map.current?.goToPlace(picked);
          }}
          onClear={() => setPlace(null)}
          onClose={() => {
            Keyboard.dismiss();
            closeSearch();
          }}
          onListOpen={setListOpen}
          maxListHeight={listHeight({
            listTop: BELOW_SEARCH,
            mapHeight: mapHeight - bottomInset,
            // The map starts right below the status bar.
            keyboardTop: keyboardTop === null ? null : keyboardTop - insets.top,
          })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: {
    flex: 1,
    minHeight: 0,
  },
  // Room for all that floats over it. With large text or a card on a small
  // phone the panel below gives way instead, and scrolls. Not after Finish:
  // the keyboard is up then, and the hike's name needs the room.
  roomy: {
    minHeight: 236,
  },
});
