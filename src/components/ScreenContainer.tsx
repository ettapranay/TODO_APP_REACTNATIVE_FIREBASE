import React from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTheme} from 'react-native-paper';
import {spacing} from '../theme';
import {useKeyboardHeight} from '../hooks/useKeyboardHeight';
import {MAX_FORM_WIDTH} from '../utils/layout';

// Scrollable, keyboard-aware page wrapper used by form screens.
// `hasHeader`: screen sits under a navigation header, which already clears the status bar.
export function ScreenContainer({children, hasHeader = false}: {children: React.ReactNode; hasHeader?: boolean}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background, paddingBottom: keyboard}]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          {paddingTop: (hasHeader ? 0 : insets.top) + spacing.lg, paddingBottom: (keyboard ? 0 : insets.bottom) + spacing.lg},
        ]}>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  // On a wide screen (landscape, tablet) forms stay a readable column in the middle instead of stretching edge to edge.
  content: {flexGrow: 1, paddingHorizontal: spacing.lg, width: '100%', maxWidth: MAX_FORM_WIDTH + spacing.lg * 2, alignSelf: 'center'},
});
