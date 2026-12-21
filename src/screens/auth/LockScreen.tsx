import React, {useState} from 'react';
import {View} from 'react-native';
import {Button, HelperText, Text, TextInput, useTheme} from 'react-native-paper';
import {ScreenContainer} from '../../components/ScreenContainer';
import {useAppLockStore} from '../../store/appLockStore';
import {useAuthStore} from '../../store/authStore';
import {appLockService} from '../../services/applock/appLockService';
import {authService} from '../../services/auth/authService';
import {MAX_PIN_LENGTH} from '../../utils/applock';

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 30_000;

/** Shown instead of the main app whenever app-lock is on and the app is (re)opened - not a navigable stack screen. */
export function LockScreen() {
  const theme = useTheme();
  const uid = useAuthStore(s => s.user?.uid);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const cooling = Date.now() < cooldownUntil;

  const unlock = async () => {
    if (!uid || cooling) return;
    setBusy(true);
    setError('');
    try {
      const ok = await appLockService.verify(uid, pin);
      if (ok) {
        useAppLockStore.getState().setLocked(false);
        return;
      }
      const next = attempts + 1;
      setAttempts(next);
      setPin('');
      if (next >= MAX_ATTEMPTS) {
        setCooldownUntil(Date.now() + COOLDOWN_MS);
        setError(`Too many attempts. Try again in ${COOLDOWN_MS / 1000}s.`);
      } else {
        setError('Incorrect PIN');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
      <Text variant="headlineMedium" style={{marginBottom: 4}}>Enter your PIN</Text>
      <Text variant="bodyLarge" style={{color: theme.colors.onSurfaceVariant, marginBottom: 24}}>
        Unlock to continue.
      </Text>
      <TextInput
        mode="outlined"
        label="PIN"
        value={pin}
        onChangeText={t => setPin(t.replace(/\D/g, '').slice(0, MAX_PIN_LENGTH))}
        secureTextEntry
        keyboardType="number-pad"
        autoFocus
        editable={!cooling && !busy}
        onSubmitEditing={() => void unlock()}
        testID="lock-pin"
      />
      <HelperText type="error" visible={!!error}>{error}</HelperText>
      <Button mode="contained" onPress={() => void unlock()} loading={busy} disabled={busy || cooling || !pin} contentStyle={{height: 50}} testID="lock-unlock">
        Unlock
      </Button>
      <View style={{marginTop: 12, alignItems: 'center'}}>
        <Button onPress={() => void authService.logout()} testID="lock-forgot">
          Forgot PIN? Sign out
        </Button>
      </View>
    </ScreenContainer>
  );
}
