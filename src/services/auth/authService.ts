import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  type User,} from '@react-native-firebase/auth';
import {doc, setDoc, serverTimestamp} from '@react-native-firebase/firestore';
import {firebaseAuth, firestoreDb} from '../firebase';

export type AuthUser = User;

export const authService = {
  onAuthChanged(cb: (user: AuthUser | null) => void) {
    return onAuthStateChanged(firebaseAuth(), cb);
  },

  async register(displayName: string, email: string, password: string) {
    const cred = await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), password);
    await updateProfile(cred.user, {displayName: displayName.trim()});
    // Profile doc; ownership is enforced by security rules (uid in path must equal auth uid).
    await setDoc(doc(firestoreDb(), 'users', cred.user.uid), {
      displayName: displayName.trim(),
      email: email.trim().toLowerCase(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return cred.user;
  },

  async login(email: string, password: string) {
    const cred = await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password);
    return cred.user;
  },

  logout() {
    return signOut(firebaseAuth());
  },

  resetPassword(email: string) {
    return sendPasswordResetEmail(firebaseAuth(), email.trim());
  },

  async updateDisplayName(user: AuthUser, displayName: string) {
    await updateProfile(user, {displayName: displayName.trim()});
    await setDoc(
      doc(firestoreDb(), 'users', user.uid),
      {displayName: displayName.trim(), updatedAt: serverTimestamp()},
      {merge: true},
    );
  },
};
