import React from 'react';
import {StyleSheet} from 'react-native';
import {Chip, useTheme} from 'react-native-paper';

type Props = {
  selected: boolean;
  children: React.ReactNode;
  onPress?: () => void;
  onClose?: () => void;
  icon?: string;
  testID?: string;
};

/**
 * Filter / toggle chip with an unmistakable state: unselected = outlined, selected = filled with the primary container colour,
 * bold-ish text and a check mark (state is never carried by colour alone).
 */
export function FilterChip({selected, children, onPress, onClose, icon, testID}: Props) {
  const theme = useTheme();
  return (
    <Chip
      mode={selected ? 'flat' : 'outlined'}
      selected={selected}
      showSelectedCheck={selected && !icon}
      icon={icon}
      onPress={onPress}
      onClose={onClose}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{selected}}
      style={[
        styles.chip,
        selected
          ? {backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.primary, borderWidth: 1}
          : {backgroundColor: 'transparent', borderColor: theme.colors.outline},
      ]}
      textStyle={selected ? {color: theme.colors.onPrimaryContainer, fontWeight: '600'} : {color: theme.colors.onSurface}}>
      {children}
    </Chip>
  );
}

const styles = StyleSheet.create({chip: {marginRight: 8}});
