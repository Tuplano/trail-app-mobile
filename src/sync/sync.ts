import * as Network from 'expo-network';
import { AppState } from 'react-native';

import { getDb } from '@/db/database';
import { resetFailedHikes, setSyncStatus } from '@/db/hikes';
import { enqueueUnsyncedHikes, getNextAttemptAt, makeAllDue } from '@/db/outbox';
import { getSettings } from '@/db/settings';
import type { Db } from '@/db/types';
import { signedInUserId } from '@/features/auth/auth-store';

import { AccountChangedError, assertSignedInAs, isAccountChange } from './account-guard';
import { claimHikes } from './claim-hikes';
import { downloadHikes } from './download-hikes';
import { processOutbox, type UploadHandlers } from './process-outbox';
import { loadSyncCounts, useSyncStatusStore } from './sync-status-store';
import { fetchServerStats } from './server-stats';
import { uploadHike } from './upload-hike';
import { uploadHikeDelete } from './upload-hike-delete';
import { uploadHikeEdit } from './upload-hike-edit';
import { uploadPost } from './upload-post';
import { uploadPostDelete } from './upload-post-delete';

/** What uploads each kind of outbox item. */
const HANDLERS: UploadHandlers = {
  // Shows how far the upload has got in the history.
  hike: (db, item) =>
    uploadHike(db, item, (uploadProgress) =>
      useSyncStatusStore.getState().update({ uploadProgress }),
    ),
  post: (db, item) => uploadPost(db, item, () => photosAllowedNow(db)),
  hike_delete: uploadHikeDelete,
  post_delete: uploadPostDelete,
  hike_edit: uploadHikeEdit,
};

/**
 * Online means connected with working internet. Android confirms the internet
 * actually works; when a platform can't tell (undefined), trust "connected"
 * and let a failed upload be retried.
 */
export function isOnline(state: Network.NetworkState): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
}

/** Wi-Fi or a cable: connections that don't use up a mobile data plan. */
export function isUnmetered(state: Network.NetworkState): boolean {
  return (
    state.type === Network.NetworkStateType.WIFI || state.type === Network.NetworkStateType.ETHERNET
  );
}

/** Whether photos may upload on the connection the phone has right now. */
async function photosAllowedNow(db: Db): Promise<boolean> {
  const { photosOnWifiOnly } = await getSettings(db);
  return !photosOnWifiOnly || isUnmetered(await Network.getNetworkStateAsync());
}

let running: Promise<void> | null = null;
let runAgain = false;
let started = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let serverStatsTimer: ReturnType<typeof setTimeout> | null = null;
let serverStatsChecksLeft = 0;

/**
 * The server works out a hike's final numbers a few seconds after its upload.
 * After an upload, the app asks again this often, this many times, while the
 * app stays open; later runs (app opened, internet back) ask too.
 */
const SERVER_STATS_RECHECK_MS = 15_000;
const SERVER_STATS_RECHECKS = 4;

const showStatus = useSyncStatusStore.getState().update;

/** Accounts whose older, ownerless hikes were already checked since the app started. */
const claimedFor = new Set<string>();
/** Accounts whose past hikes are all on the phone, as far as this app run knows. */
const downloadedFor = new Set<string>();

/** Logs a step that failed, unless it only stopped because the account changed. */
function warnUnlessSwitched(message: string, error: unknown, userId: string): void {
  if (!isAccountChange(error, userId)) console.warn(message, error);
}

/**
 * Once per account each time the app starts: gives hikes saved before the
 * app recorded owners to this account, if the server says they're its own
 * (see claimHikes). Never throws; a failure is tried again on the next run.
 */
async function claimOldHikes(userId: string): Promise<void> {
  if (claimedFor.has(userId)) return;
  try {
    // History reloads by itself: the sync run that follows changes the status.
    await claimHikes(await getDb(), userId);
    claimedFor.add(userId);
  } catch (error) {
    warnUnlessSwitched('Could not check older hikes with the server', error, userId);
  }
}

/** Copies the upload counts to the status store. Never throws: it's only a display. */
async function refreshStatus(): Promise<void> {
  const userId = signedInUserId();
  if (!userId) return;
  try {
    const counts = await loadSyncCounts(await getDb(), userId);
    // Don't show one account's counts to the next.
    if (signedInUserId() === userId) showStatus(counts);
  } catch (error) {
    console.warn('Could not read the sync status', error);
  }
}

function clearRetryTimer(): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

/**
 * Saves the server's final numbers for hikes it has processed. Never throws:
 * a failure only means the phone's estimate shows a little longer. Returns
 * whether some uploaded hikes are still waiting to be processed.
 */
async function refreshServerStats(userId: string): Promise<boolean> {
  try {
    const { updated, notReady } = await fetchServerStats(await getDb(), userId);
    assertSignedInAs(userId);
    if (updated > 0) showStatus({ serverStatsAt: Date.now() });
    return notReady > 0;
  } catch (error) {
    warnUnlessSwitched('Could not fetch final stats from the server', error, userId);
    return false;
  }
}

/** Asks for final numbers again shortly, while some are still being worked out. */
function scheduleServerStatsCheck(): void {
  if (!started || serverStatsTimer || serverStatsChecksLeft <= 0) return;
  serverStatsChecksLeft--;
  serverStatsTimer = setTimeout(() => {
    serverStatsTimer = null;
    requestSync();
  }, SERVER_STATS_RECHECK_MS);
}

/**
 * While the app is open, wakes sync up when the next failed item's wait is
 * over, so it's retried on time instead of at the next trigger. (With the app
 * in the background timers pause; returning to the app syncs anyway.)
 */
async function scheduleRetry(): Promise<void> {
  clearRetryTimer();
  const userId = signedInUserId();
  if (!started || !userId) return;
  // Items due already but not sent are waiting for something else, not for a time.
  const next = await getNextAttemptAt(await getDb(), userId, Date.now());
  if (next == null || next <= Date.now()) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    requestSync();
  }, next - Date.now());
}

/**
 * Saves the account's hikes that are on the server but not on this phone
 * (another phone, a reinstall), a few per run until none are left; then not
 * again until the app restarts. Never throws: History just fills in later.
 */
async function downloadPastHikes(userId: string): Promise<void> {
  if (downloadedFor.has(userId)) return;
  try {
    const { saved, remaining } = await downloadHikes(await getDb(), userId);
    assertSignedInAs(userId);
    if (saved > 0) showStatus({ serverStatsAt: Date.now() }); // History re-reads
    if (remaining > 0) runAgain = true;
    else downloadedFor.add(userId);
  } catch (error) {
    warnUnlessSwitched('Could not download past hikes', error, userId);
  }
}

/**
 * One run for one account, each request signed as that account. Throws
 * AccountChangedError as soon as a step ends with someone else (or nobody)
 * signed in: the rest of the run would be for the wrong person.
 */
async function syncAccount(userId: string): Promise<void> {
  await claimOldHikes(userId);
  assertSignedInAs(userId);
  await downloadPastHikes(userId);
  assertSignedInAs(userId);
  await refreshStatus(); // show what's about to upload
  assertSignedInAs(userId);
  showStatus({ syncing: true });
  const run = await processOutbox(await getDb(), userId, HANDLERS);
  if (__DEV__) console.info('Sync run', run);
  assertSignedInAs(userId);
  if (run.uploaded > 0) {
    showStatus({ lastUploadAt: Date.now() });
    serverStatsChecksLeft = SERVER_STATS_RECHECKS;
  }
  if (run.deleted > 0) showStatus({ lastDeleteAt: Date.now() });
  if (run.changed > 0) showStatus({ lastChangeAt: Date.now() });
  const stillProcessing = await refreshServerStats(userId);
  assertSignedInAs(userId);
  if (stillProcessing) scheduleServerStatsCheck();
}

/** One run for whoever is signed in, if the phone is online. Never throws. */
async function runOnce(): Promise<void> {
  try {
    const state = await Network.getNetworkStateAsync();
    const online = isOnline(state);
    showStatus({ online, unmetered: online && isUnmetered(state) });
    if (!online) return;
    // Only the signed-in account's hikes and posts upload, as that account.
    const userId = signedInUserId();
    if (!userId) return;
    await syncAccount(userId);
    await scheduleRetry();
  } catch (error) {
    // The next account's own run follows; nothing went wrong.
    if (!(error instanceof AccountChangedError)) console.warn('Sync failed', error);
  }
}

/**
 * Uploads what's waiting in the outbox, if the phone is online. Safe to call
 * often: while a run is going, calls just ask for one more run afterwards
 * (something may have been queued, or another account signed in, meanwhile),
 * so only one run is ever active.
 */
export function requestSync(): Promise<void> {
  if (running) {
    runAgain = true;
    return running;
  }
  running = (async () => {
    // Nothing may wait between the last check of runAgain and clearing
    // `running`: a sync asked for in between would never happen.
    do {
      runAgain = false;
      await runOnce();
    } while (runAgain);
    running = null;
    showStatus({ syncing: false });
    await refreshStatus(); // also when offline, so Home shows what's waiting
  })();
  return running;
}

/**
 * The hiker tapped Retry: put hikes the upload gave up on back in the queue,
 * stop waiting out any backoff, and sync now. A hike the server rejected may
 * be rejected again; then it goes back to 'failed' and Retry shows again.
 */
export async function retryUploads(): Promise<void> {
  const userId = signedInUserId();
  if (!userId) return;
  const db = await getDb();
  await resetFailedHikes(db, userId);
  await enqueueUnsyncedHikes(db, userId);
  await makeAllDue(db, userId);
  await requestSync();
}

/**
 * The hiker tapped Retry on one failed hike in the history: put just that
 * hike back in the queue and sync now. Like retryUploads, the server may
 * reject it again, and then it goes back to 'failed'.
 */
export async function retryHikeUpload(hikeId: string): Promise<void> {
  const userId = signedInUserId();
  if (!userId) return;
  const db = await getDb();
  await setSyncStatus(db, hikeId, 'pending');
  // Queues it with no wait (and any other hike whose queuing was missed).
  await enqueueUnsyncedHikes(db, userId);
  await requestSync();
}

/**
 * The signal is back after being lost. An upload that failed meanwhile failed
 * for lack of signal, not because the server is broken, so don't make it sit
 * out its retry wait (up to an hour): make everything due and sync now.
 */
async function syncAfterReconnect(): Promise<void> {
  const userId = signedInUserId();
  try {
    if (userId) await makeAllDue(await getDb(), userId);
  } catch (error) {
    console.warn('Could not cut the retry wait short', error);
  }
  await requestSync();
}

/**
 * Starts syncing automatically: now, whenever the internet comes back,
 * whenever the app returns to the foreground, and when a failed item is due
 * to be retried. Returns a function that stops it.
 */
export function startSync(): () => void {
  started = true;
  let wasOnline: boolean | null = null;
  let wasUnmetered = false;
  const network = Network.addNetworkStateListener((state) => {
    const online = isOnline(state);
    const unmetered = online && isUnmetered(state);
    showStatus({ online, unmetered });
    if (online && wasOnline === false)
      void syncAfterReconnect(); // just came back online
    else if (online && wasOnline === null)
      requestSync(); // first check
    else if (unmetered && !wasUnmetered) requestSync(); // onto Wi-Fi: photos may go now
    wasOnline = online;
    wasUnmetered = unmetered;
  });
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') requestSync();
  });
  requestSync();

  return () => {
    started = false;
    clearRetryTimer();
    if (serverStatsTimer) clearTimeout(serverStatsTimer);
    serverStatsTimer = null;
    network.remove();
    app.remove();
  };
}
