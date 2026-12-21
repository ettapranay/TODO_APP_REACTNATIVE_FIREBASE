import AsyncStorage from '@react-native-async-storage/async-storage';
import {hashPin, verifyPin} from '../../utils/applock';

const key = (uid: string) => `applock.pin.${uid}`;

export const appLockService = {
  async hasPin(uid: string): Promise<boolean> {
    return (await AsyncStorage.getItem(key(uid))) != null;
  },
  async setPin(uid: string, pin: string): Promise<void> {
    await AsyncStorage.setItem(key(uid), hashPin(pin));
  },
  async clearPin(uid: string): Promise<void> {
    await AsyncStorage.removeItem(key(uid));
  },
  async verify(uid: string, pin: string): Promise<boolean> {
    const hash = await AsyncStorage.getItem(key(uid));
    return hash != null && verifyPin(pin, hash);
  },
};
