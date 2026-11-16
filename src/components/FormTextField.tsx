import React from 'react';
import {Controller, type Control, type FieldValues, type Path} from 'react-hook-form';
import {HelperText, TextInput, type TextInputProps} from 'react-native-paper';
import {View} from 'react-native';

type Props<T extends FieldValues> = Omit<TextInputProps, 'value' | 'onChangeText' | 'error'> & {
  control: Control<T>;
  name: Path<T>;
};

export function FormTextField<T extends FieldValues>({control, name, ...rest}: Props<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({field: {onChange, onBlur, value}, fieldState: {error}}) => (
        <View>
          <TextInput disableFullscreenUI
            mode="outlined"
            value={value ?? ''}
            onChangeText={onChange}
            onBlur={onBlur}
            error={!!error}
            {...rest}
          />
          <HelperText type="error" visible={!!error}>
            {error?.message ?? ' '}
          </HelperText>
        </View>
      )}
    />
  );
}
