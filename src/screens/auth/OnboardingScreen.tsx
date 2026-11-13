import React, {useRef, useState} from 'react';
import {FlatList, StyleSheet, View, useWindowDimensions} from 'react-native';
import {Button, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {AuthStackParamList} from '../../navigation/types';
import {useSettingsStore} from '../../store/settingsStore';

const PAGES = [
  {icon: 'note-edit-outline', title: 'Capture anything', body: 'Rich-text notes, checklists and attachments, always at hand.'},
  {icon: 'check-circle-outline', title: 'Get things done', body: 'Tasks with priorities, due dates, subtasks and recurring schedules.'},
  {icon: 'bell-ring-outline', title: 'Never forget', body: 'Reminders that work offline, and your data synced when you are back online.'},
] as const;

type Props = NativeStackScreenProps<AuthStackParamList, 'Onboarding'>;

export function OnboardingScreen({navigation}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {width} = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const ref = useRef<FlatList>(null);
  const markSeen = useSettingsStore(s => s.setOnboardingSeen);
  const last = index === PAGES.length - 1;

  const finish = () => {
    markSeen();
    navigation.replace('Login');
  };

  return (
    <View style={[styles.c, {backgroundColor: theme.colors.background, paddingTop: insets.top, paddingBottom: insets.bottom + 16}]}>
      <View style={styles.skipRow}>
        {!last && <Button onPress={finish}>Skip</Button>}
      </View>
      <FlatList
        ref={ref}
        data={PAGES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={p => p.title}
        onMomentumScrollEnd={e => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({item}) => (
          <View style={[styles.page, {width}]}>
            <View style={[styles.badge, {backgroundColor: theme.colors.primaryContainer}]}>
              <MaterialDesignIcons name={item.icon} size={72} color={theme.colors.onPrimaryContainer} />
            </View>
            <Text variant="headlineSmall" style={styles.title}>{item.title}</Text>
            <Text variant="bodyLarge" style={[styles.body, {color: theme.colors.onSurfaceVariant}]}>{item.body}</Text>
          </View>
        )}
      />
      <View style={styles.dots}>
        {PAGES.map((p, i) => (
          <View key={p.title} style={[styles.dot, {backgroundColor: i === index ? theme.colors.primary : theme.colors.outlineVariant}]} />
        ))}
      </View>
      <Button
        mode="contained"
        style={styles.cta}
        contentStyle={styles.ctaContent}
        onPress={() => (last ? finish() : ref.current?.scrollToIndex({index: index + 1}))}>
        {last ? 'Get started' : 'Next'}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  c: {flex: 1},
  skipRow: {height: 48, alignItems: 'flex-end', paddingHorizontal: 8},
  page: {alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32},
  badge: {width: 160, height: 160, borderRadius: 80, alignItems: 'center', justifyContent: 'center', marginBottom: 32},
  title: {textAlign: 'center', marginBottom: 12},
  body: {textAlign: 'center'},
  dots: {flexDirection: 'row', justifyContent: 'center', marginVertical: 16},
  dot: {width: 8, height: 8, borderRadius: 4, marginHorizontal: 4},
  cta: {marginHorizontal: 24},
  ctaContent: {height: 52},
});
