import React, {useState} from 'react';
import {Button, HelperText, Text, useTheme} from 'react-native-paper';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {AuthStackParamList} from '../../navigation/types';
import {FormTextField} from '../../components/FormTextField';
import {ScreenContainer} from '../../components/ScreenContainer';
import {authService} from '../../services/auth/authService';
import {friendlyError} from '../../utils/firebaseErrors';
import {resetSchema, type ResetForm} from '../../utils/validation';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({navigation}: Props) {
  const theme = useTheme();
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const {control, handleSubmit, formState: {isSubmitting}} = useForm<ResetForm>({
    resolver: zodResolver(resetSchema),
    defaultValues: {email: ''},
  });

  const onSubmit = handleSubmit(async v => {
    setError('');
    try {
      await authService.resetPassword(v.email);
      setSent(true);
    } catch (e) {
      setError(friendlyError(e));
    }
  });

  return (
    <ScreenContainer>
      <Text variant="headlineMedium" style={{marginBottom: 4}}>Reset password</Text>
      <Text variant="bodyLarge" style={{color: theme.colors.onSurfaceVariant, marginBottom: 24}}>
        Enter your account email and we will send you a reset link.
      </Text>
      <FormTextField control={control} name="email" label="Email" keyboardType="email-address" autoCapitalize="none" testID="reset-email" />
      <HelperText type="error" visible={!!error}>{error}</HelperText>
      {sent && (
        <Text style={{color: theme.colors.primary, marginBottom: 12}} testID="reset-sent">
          If an account exists for that email, a reset link is on its way.
        </Text>
      )}
      <Button mode="contained" onPress={() => onSubmit()} loading={isSubmitting} disabled={isSubmitting} contentStyle={{height: 50}} testID="reset-submit">
        Send reset link
      </Button>
      <Button style={{marginTop: 12}} onPress={() => navigation.goBack()}>Back to sign in</Button>
    </ScreenContainer>
  );
}
