import React, {useState} from 'react';
import {Appbar, Button, HelperText, Text, TextInput, useTheme} from 'react-native-paper';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ScreenContainer} from '../../components/ScreenContainer';
import {useAuthStore} from '../../store/authStore';
import {useSettingsStore} from '../../store/settingsStore';
import {appLockService} from '../../services/applock/appLockService';
import {isValidPinFormat, MAX_PIN_LENGTH, MIN_PIN_LENGTH} from '../../utils/applock';

type Props = NativeStackScreenProps<MainStackParamList, 'SetPin'>;

/** Used both for first-time PIN setup (mode 'create', turns app-lock on when done) and "Change PIN" (mode 'change'). */
export function SetPinScreen({route, navigation}: Props) {
  const theme = useTheme();
  const mode = route.params?.mode ?? 'create';
  const uid = useAuthStore(s => s.user?.uid);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!uid) return;
    setError('');
    if (!isValidPinFormat(pin)) {
      setError(`PIN must be ${MIN_PIN_LENGTH}-${MAX_PIN_LENGTH} digits.`);
      return;
    }
    if (pin !== confirm) {
      setError('PINs do not match.');
      return;
    }
    setBusy(true);
    try {
      await appLockService.setPin(uid, pin);
      if (mode === 'create') useSettingsStore.getState().setAppLockEnabled(true);
      navigation.goBack();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={mode === 'create' ? 'Set a PIN' : 'Change PIN'} />
      </Appbar.Header>
      <ScreenContainer hasHeader>
        <Text variant="bodyLarge" style={{color: theme.colors.onSurfaceVariant, marginBottom: 16}}>
          This PIN unlocks the app. There is no way to recover a forgotten PIN - you would need to sign out and back in.
        </Text>
        <TextInput
          mode="outlined"
          label="New PIN"
          value={pin}
          onChangeText={t => setPin(t.replace(/\D/g, '').slice(0, MAX_PIN_LENGTH))}
          secureTextEntry
          keyboardType="number-pad"
          autoFocus
          testID="setpin-pin"
          style={{marginBottom: 12}}
        />
        <TextInput
          mode="outlined"
          label="Confirm PIN"
          value={confirm}
          onChangeText={t => setConfirm(t.replace(/\D/g, '').slice(0, MAX_PIN_LENGTH))}
          secureTextEntry
          keyboardType="number-pad"
          onSubmitEditing={() => void save()}
          testID="setpin-confirm"
        />
        <HelperText type="error" visible={!!error}>{error}</HelperText>
        <Button mode="contained" onPress={() => void save()} loading={busy} disabled={busy} contentStyle={{height: 50}} testID="setpin-save">
          Save
        </Button>
      </ScreenContainer>
    </>
  );
}
