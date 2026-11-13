import React from 'react';
import {KeyboardAvoidingView, Platform, ScrollView, StyleSheet} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTheme} from 'react-native-paper';
import {spacing} from '../theme';

// Scrollable, keyboard-aware page wrapper used by form screens.
// `hasHeader`: screen sits under a navigation header, which already clears the status bar.
export function ScreenContainer({children, hasHeader = false}: {children: React.ReactNode; hasHeader?: boolean}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={[styles.flex, {backgroundColor: theme.colors.background}]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          {paddingTop: (hasHeader ? 0 : insets.top) + spacing.lg, paddingBottom: insets.bottom + spacing.lg},
        ]}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  content: {flexGrow: 1, paddingHorizontal: spacing.lg},
});
