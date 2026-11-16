// Single place where Firebase is initialised/accessed. Nothing else imports Firebase SDK getters directly.
import {getApp} from '@react-native-firebase/app';
import {getAuth} from '@react-native-firebase/auth';
import {initializeFirestore, type Firestore} from '@react-native-firebase/firestore';

export const firebaseAuth = () => getAuth();

let db: Firestore | null = null;
/**
 * Firestore's own offline cache is switched OFF on purpose. The app keeps all data in its SQLite database (the single source of
 * truth, see docs/OFFLINE_SYNC_ARCHITECTURE.md) and talks to Firestore only through the sync engine. With the SDK cache on, a write
 * made while offline would be queued silently inside the SDK and its promise would not settle until the network returned, and reads
 * could be answered from a second, unmanaged copy of the data.
 */
export const firestoreDb = (): Firestore => {
  if (!db) db = initializeFirestore(getApp(), {persistence: false});
  return db;
};
