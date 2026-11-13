import React, {useState} from 'react';
import {Button, HelperText, Text, TextInput, useTheme} from 'react-native-paper';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {AuthStackParamList} from '../../navigation/types';
import {FormTextField} from '../../components/FormTextField';
import {ScreenContainer} from '../../components/ScreenContainer';
import {authService} from '../../services/auth/authService';
import {useAuthStore} from '../../store/authStore';
import {friendlyError} from '../../utils/firebaseErrors';
import {registerSchema, type RegisterForm} from '../../utils/validation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export function RegisterScreen({navigation}: Props) {
  const theme = useTheme();
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const setDisplayName = useAuthStore(s => s.setDisplayName);
  const {control, handleSubmit, formState: {isSubmitting}} = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {displayName: '', email: '', password: '', confirm: ''},
  });

  const onSubmit = handleSubmit(async v => {
    setError('');
    try {
      await authService.register(v.displayName, v.email, v.password);
      setDisplayName(v.displayName.trim());
    } catch (e) {
      setError(friendlyError(e));
    }
  });

  return (
    <ScreenContainer>
      <Text variant="headlineMedium" style={{marginBottom: 4}}>Create your account</Text>
      <Text variant="bodyLarge" style={{color: theme.colors.onSurfaceVariant, marginBottom: 24}}>
        Your data stays private to your account.
      </Text>
      <FormTextField control={control} name="displayName" label="Name" autoCapitalize="words" testID="reg-name" />
      <FormTextField control={control} name="email" label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" testID="reg-email" />
      <FormTextField
        control={control}
        name="password"
        label="Password"
        secureTextEntry={!showPw}
        autoCapitalize="none"
        testID="reg-password"
        right={<TextInput.Icon icon={showPw ? 'eye-off' : 'eye'} onPress={() => setShowPw(s => !s)} />}
      />
      <FormTextField control={control} name="confirm" label="Confirm password" secureTextEntry={!showPw} autoCapitalize="none" testID="reg-confirm" />
      <HelperText type="error" visible={!!error}>{error}</HelperText>
      <Button mode="contained" onPress={() => onSubmit()} loading={isSubmitting} disabled={isSubmitting} contentStyle={{height: 50}} testID="reg-submit">
        Create account
      </Button>
      <Button style={{marginTop: 12}} onPress={() => navigation.navigate('Login')}>
        Already have an account? Sign in
      </Button>
    </ScreenContainer>
  );
}
