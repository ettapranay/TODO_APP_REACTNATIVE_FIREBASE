import React, {useEffect, useState} from 'react';
import {View} from 'react-native';
import {Appbar, Button, Dialog, Portal, Text, useTheme} from 'react-native-paper';
import {useSyncStore} from '../store/syncStore';
import {syncRuntime} from '../sync/runtime';
import type {ConflictRecord} from '../sync/localStore';

const ICON = {idle: 'cloud-check-outline', syncing: 'cloud-sync-outline', offline: 'cloud-off-outline', error: 'cloud-alert-outline'} as const;

const ago = (t: number | null) => {
  if (!t) return 'never';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(t).toLocaleString();
};

/** App-bar button showing the sync state; opens the details dialog. */
export function SyncIndicator() {
  const st = useSyncStore(s => s.state);
  const pending = useSyncStore(s => s.pending);
  const failed = useSyncStore(s => s.failed);
  const [open, setOpen] = useState(false);
  const icon = failed ? 'cloud-alert-outline' : pending && st !== 'offline' ? 'cloud-upload-outline' : ICON[st];
  return (
    <>
      <Appbar.Action icon={icon} onPress={() => setOpen(true)} testID="sync-indicator" accessibilityLabel={`Sync status: ${st}`} />
      <SyncStatusDialog visible={open} onDismiss={() => setOpen(false)} />
    </>
  );
}

export function SyncStatusDialog({visible, onDismiss}: {visible: boolean; onDismiss: () => void}) {
  const theme = useTheme();
  const {state, online, pending, failed, retrying, retryError, lastSyncAt, lastError, conflictsUnseen} = useSyncStore();
  const [conflicts, setConflicts] = useState<ConflictRecord[]>([]);

  useEffect(() => {
    if (!visible) return;
    syncRuntime.localStore().conflicts(true).then(setConflicts).catch(() => setConflicts([]));
  }, [visible, conflictsUnseen]);

  const label =
    !online || state === 'offline'
      ? 'Offline: changes are saved on this phone and will sync when you are back online.'
      : state === 'syncing'
        ? 'Syncing…'
        : state === 'error'
          ? 'Last sync failed.'
          : retrying > 0
            ? 'Some changes were refused by the server and are being retried.'
            : pending > 0
              ? 'Changes are waiting to upload.'
              : 'Everything is up to date.';
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss} testID="sync-dialog">
        <Dialog.Title>Sync</Dialog.Title>
        <Dialog.Content>
          <Text variant="bodyMedium" testID="sync-label">{label}</Text>
          <View style={{marginTop: 12}}>
            <Text variant="bodySmall" testID="sync-last">Last synced: {ago(lastSyncAt)}</Text>
            <Text variant="bodySmall" testID="sync-pending">Waiting to upload: {pending}</Text>
            {retrying > 0 && !!retryError && (
              <Text variant="bodySmall" style={{color: theme.colors.error}} numberOfLines={3} testID="sync-retrying">
                {retryError}
              </Text>
            )}
            {failed > 0 && (
              <Text variant="bodySmall" style={{color: theme.colors.error}} testID="sync-failed">
                Could not upload: {failed}
              </Text>
            )}
            {!!lastError && state === 'error' && (
              <Text variant="bodySmall" style={{color: theme.colors.error}} numberOfLines={3}>
                {lastError}
              </Text>
            )}
          </View>
          {conflicts.length > 0 && (
            <View style={{marginTop: 12}} testID="sync-conflicts">
              <Text variant="titleSmall">Edited on two devices</Text>
              <Text variant="bodySmall">
                {conflicts.length} item(s) were changed on another device at the same time. Both versions were kept; look for “(conflict copy)”.
              </Text>
            </View>
          )}
        </Dialog.Content>
        <Dialog.Actions>
          {conflicts.length > 0 && (
            <Button
              onPress={async () => {
                await syncRuntime.localStore().markConflictsSeen();
                await syncRuntime.refreshCounts();
                setConflicts([]);
              }}
              testID="sync-dismiss-conflicts">
              Dismiss notice
            </Button>
          )}
          {failed > 0 && (
            <Button onPress={() => void syncRuntime.retryFailed()} testID="sync-retry">
              Retry failed
            </Button>
          )}
          <Button onPress={() => void syncRuntime.fullResync()} disabled={state === 'syncing'} testID="sync-full">
            Full resync
          </Button>
          <Button onPress={() => void syncRuntime.syncNow()} disabled={state === 'syncing'} testID="sync-now">
            Sync now
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
