import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {DateTimePickerAndroid} from '@react-native-community/datetimepicker';

/** Opens the native Android date or time dialog. Calls `onPick` only when the user confirms. */
export function pickDateTime(mode: 'date' | 'time', value: Date, onPick: (d: Date) => void) {
  DateTimePickerAndroid.open({
    value,
    mode,
    is24Hour: false,
    onChange: (e, d) => {
      if (e.type === 'set' && d) onPick(d);
    },
  });
}

type Props = {
  icon: string;
  label: string;
  /** Text shown when a value is set; undefined = not set. */
  valueText?: string;
  placeholder?: string;
  error?: string;
  onPress: () => void;
  onClear?: () => void;
  testID?: string;
};

/** A tappable "row" used for due date, time, start date, reminder and repeat. */
export function FieldRow({icon, label, valueText, placeholder = 'Not set', error, onPress, onClear, testID}: Props) {
  const theme = useTheme();
  return (
    <View>
      <Pressable onPress={onPress} style={styles.row} testID={testID} accessibilityLabel={`${label}: ${valueText ?? placeholder}`}>
        <MaterialDesignIcons name={icon as never} size={24} color={theme.colors.onSurfaceVariant} />
        <View style={styles.text}>
          <Text variant="labelMedium" style={{color: theme.colors.onSurfaceVariant}}>{label}</Text>
          <Text variant="bodyLarge" style={{color: valueText ? theme.colors.onSurface : theme.colors.outline}}>{valueText ?? placeholder}</Text>
        </View>
        {valueText && onClear && (
          <Pressable onPress={onClear} hitSlop={10} testID={testID ? `${testID}-clear` : undefined} accessibilityLabel={`Clear ${label}`}>
            <MaterialDesignIcons name="close-circle-outline" size={22} color={theme.colors.onSurfaceVariant} />
          </Pressable>
        )}
      </Pressable>
      {!!error && <Text variant="labelSmall" style={{color: theme.colors.error, marginLeft: 40, marginBottom: 4}}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 10, minHeight: 56},
  text: {flex: 1, marginLeft: 16},
});
