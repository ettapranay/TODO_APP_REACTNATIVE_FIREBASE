// Single place where Firebase is initialised/accessed. Nothing else imports Firebase SDK getters directly.
import {getAuth} from '@react-native-firebase/auth';
import {getFirestore} from '@react-native-firebase/firestore';

export const firebaseAuth = () => getAuth();
export const firestoreDb = () => getFirestore();
