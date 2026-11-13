import React from 'react';
import {StyleSheet, View} from 'react-native';
import {Appbar, Text, useTheme} from 'react-native-paper';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {useAuthStore} from '../../store/authStore';

type Props = NativeStackScreenProps<MainStackParamList, 'Home'>;

// Interim home. The full dashboard (notes, tasks, folders, search) arrives in M5-M9.
export function HomeScreen({navigation}: Props) {
  const theme = useTheme();
  const name = useAuthStore(s => s.displayName);
  return (
    <View style={{flex: 1, backgroundColor: theme.colors.background}}>
      <Appbar.Header>
        <Appbar.Content title="Notes & Tasks" />
        <Appbar.Action icon="account-circle-outline" onPress={() => navigation.navigate('Profile')} testID="open-profile" />
      </Appbar.Header>
      <View style={styles.c}>
        <Text variant="headlineSmall" testID="welcome">Welcome{name ? `, ${name}` : ''}</Text>
        <Text variant="bodyMedium" style={{color: theme.colors.onSurfaceVariant, marginTop: 8, textAlign: 'center'}}>
          You are signed in. Notes and tasks are coming in the next milestones.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({c: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32}});
