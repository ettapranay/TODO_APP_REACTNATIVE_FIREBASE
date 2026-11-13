import {MD3DarkTheme, MD3LightTheme, type MD3Theme} from 'react-native-paper';

// Original Material 3 palette (teal seed) - not derived from any OnePlus asset.
export const lightTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: 4,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#00696B',
    onPrimary: '#FFFFFF',
    primaryContainer: '#9CF1F3',
    onPrimaryContainer: '#002021',
    secondary: '#4A6363',
    secondaryContainer: '#CCE8E8',
    background: '#F4FAFA',
    surface: '#F4FAFA',
    surfaceVariant: '#DAE5E4',
    error: '#BA1A1A',
  },
};

export const darkTheme: MD3Theme = {
  ...MD3DarkTheme,
  roundness: 4,
  colors: {
    ...MD3DarkTheme.colors,
    primary: '#4DDADC',
    onPrimary: '#003738',
    primaryContainer: '#004F51',
    onPrimaryContainer: '#9CF1F3',
    secondary: '#B1CCCC',
    secondaryContainer: '#324B4B',
    background: '#0E1415',
    surface: '#0E1415',
    surfaceVariant: '#3F4948',
    error: '#FFB4AB',
  },
};

export const spacing = {xs: 4, sm: 8, md: 16, lg: 24, xl: 32};
