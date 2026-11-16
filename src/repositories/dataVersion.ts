/** Bumped on every successful write; caches (e.g. the search corpus) compare it to know they are stale. */
export const dataVersion = {value: 0};
export const markDataChanged = () => {
  dataVersion.value += 1;
};

// Changes that arrived from the server (sync). Screens subscribe so a list refreshes while it is open.
const remoteListeners = new Set<() => void>();
export const onRemoteChange = (fn: () => void) => {
  remoteListeners.add(fn);
  return () => {
    remoteListeners.delete(fn);
  };
};
export const notifyRemoteChange = () => {
  markDataChanged();
  remoteListeners.forEach(fn => fn());
};
