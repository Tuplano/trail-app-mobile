import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { RIDE_WARNING_TYPE } from './ride-warning-type';

/** Always the same id, so there's only ever one and it can be taken away again. */
const NOTIFICATION_ID = 'ride-warning';
/** Android: its own channel, so it can be turned off apart from stamps and levels. */
const CHANNEL_ID = 'recording';

/**
 * Tells a hiker whose phone is in a pocket that they seem to be recording a
 * ride. Made on the phone itself, so it works without signal. Does nothing
 * unless notifications are already allowed: it never asks. `stillTrue` is
 * checked last, because the ride can be over by the time the phone answers.
 */
export async function showRideNotification(stillTrue: () => boolean): Promise<void> {
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  if (Platform.OS === 'android') {
    // Must exist first, or Android shows nothing. Creating it again is fine.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'While you record',
      importance: AndroidImportance.DEFAULT,
    });
  }
  if (!stillTrue()) return;
  await Notifications.scheduleNotificationAsync({
    identifier: NOTIFICATION_ID,
    content: {
      title: "Looks like you're in a vehicle",
      body: 'Bakas is still recording. Open it to finish your hike.',
      data: { type: RIDE_WARNING_TYPE },
    },
    // Both mean right away; Android needs to know the channel.
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
  });
  if (!stillTrue()) await hideRideNotification();
}

/** Takes the notification away again. Fine when there is none. */
export async function hideRideNotification(): Promise<void> {
  await Notifications.dismissNotificationAsync(NOTIFICATION_ID);
}
