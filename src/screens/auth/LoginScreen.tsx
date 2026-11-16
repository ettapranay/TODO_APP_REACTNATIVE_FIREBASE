import React, {useState} from 'react';
import {View} from 'react-native';
import {Button, HelperText, Text, TextInput, useTheme} from 'react-native-paper';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {AuthStackParamList} from '../../navigation/types';
import {FormTextField} from '../../components/FormTextField';
import {ScreenContainer} from '../../components/ScreenContainer';
import {authService} from '../../services/auth/authService';
import {friendlyError} from '../../utils/firebaseErrors';
import {loginSchema, type LoginForm} from '../../utils/validation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({navigation}: Props) {
  const theme = useTheme();
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const {control, handleSubmit, formState: {isSubmitting}} = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: {email: '', password: ''},
  });

  const onSubmit = handleSubmit(async v => {
    setError('');
    try {
      await authService.login(v.email, v.password); // auth listener switches the navigator
    } catch (e) {
      setError(friendlyError(e));
    }
  });

  return (
    <ScreenContainer>
      <Text variant="headlineMedium" style={{marginBottom: 4}}>Welcome back</Text>
      <Text variant="bodyLarge" style={{color: theme.colors.onSurfaceVariant, marginBottom: 24}}>
        Sign in to your notes and tasks.
      </Text>
      <FormTextField control={control} name="email" label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" testID="login-email" />
      <FormTextField
        control={control}
        name="password"
        label="Password"
        secureTextEntry={!showPw}
        autoCapitalize="none"
        testID="login-password"
        right={<TextInput.Icon icon={showPw ? 'eye-off' : 'eye'} onPress={() => setShowPw(s => !s)} />}
      />
      <HelperText type="error" visible={!!error}>{error}</HelperText>
      <Button mode="contained" onPress={() => onSubmit()} loading={isSubmitting} disabled={isSubmitting} contentStyle={{height: 50}} testID="login-submit">
        Sign in
      </Button>
      <View style={{flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 12}}>
        <Button onPress={() => navigation.navigate('ForgotPassword')}>Forgot password?</Button>
        <Button onPress={() => navigation.navigate('Register')}>Create account</Button>
      </View>
    </ScreenContainer>
  );
}
