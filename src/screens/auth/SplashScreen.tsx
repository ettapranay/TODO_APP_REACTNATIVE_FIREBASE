import React from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import {Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';

export function SplashScreen() {
  const theme = useTheme();
  return (
    <View style={[styles.c, {backgroundColor: theme.colors.primaryContainer}]}>
      <MaterialDesignIcons name="notebook-check-outline" size={88} color={theme.colors.onPrimaryContainer} />
      <Text variant="headlineMedium" style={{color: theme.colors.onPrimaryContainer, marginTop: 12}}>
        Notes & Tasks
      </Text>
      <ActivityIndicator style={styles.spin} color={theme.colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  c: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  spin: {marginTop: 32},
});
