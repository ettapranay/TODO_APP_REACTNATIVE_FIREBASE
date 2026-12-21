import React, {memo} from 'react';
import {StyleSheet, View} from 'react-native';
import {Card, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {Event} from '../models/event';
import {describeRecurrence} from '../utils/recurrence';

type Props = {event: Event; start: Date; end: Date; conflict?: boolean; onPress: (e: Event) => void};

const fmtTime = (d: Date) => d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});

export const EventCard = memo(function EventCard({event, start, end, conflict, onPress}: Props) {
  const theme = useTheme();
  const muted = theme.colors.onSurfaceVariant;
  return (
    <Card mode="contained" style={[styles.card, {backgroundColor: theme.colors.surfaceVariant, borderLeftColor: event.color}]} onPress={() => onPress(event)} testID={`event-${event.id}`}>
      <Card.Content style={styles.row}>
        <View style={[styles.dot, {backgroundColor: event.color}]} />
        <View style={styles.body}>
          <Text variant="titleMedium" numberOfLines={2}>{event.title || 'Untitled event'}</Text>
          <View style={styles.meta}>
            <View style={styles.metaItem}>
              <MaterialDesignIcons name="clock-outline" size={14} color={muted} />
              <Text variant="labelMedium" style={{color: muted, marginLeft: 4}} testID="event-time">
                {event.allDay ? 'All day' : `${fmtTime(start)} - ${fmtTime(end)}`}
              </Text>
            </View>
            {!!event.location && (
              <View style={styles.metaItem}>
                <MaterialDesignIcons name="map-marker-outline" size={14} color={muted} />
                <Text variant="labelMedium" style={{color: muted, marginLeft: 3}} numberOfLines={1}>{event.location}</Text>
              </View>
            )}
            {event.recurrence && (
              <View style={styles.metaItem} accessibilityLabel={describeRecurrence(event.recurrence)}>
                <MaterialDesignIcons name="repeat" size={14} color={muted} />
              </View>
            )}
            {conflict && (
              <View style={styles.metaItem} testID="event-conflict">
                <MaterialDesignIcons name="alert-circle-outline" size={14} color={theme.colors.error} />
                <Text variant="labelMedium" style={{color: theme.colors.error, marginLeft: 3}}>Conflict</Text>
              </View>
            )}
          </View>
        </View>
      </Card.Content>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 8, borderRadius: 16, borderLeftWidth: 4},
  row: {flexDirection: 'row', alignItems: 'flex-start'},
  dot: {width: 12, height: 12, borderRadius: 6, marginTop: 6},
  body: {flex: 1, marginLeft: 12},
  meta: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 4},
  metaItem: {flexDirection: 'row', alignItems: 'center', marginRight: 12, marginTop: 2},
});
