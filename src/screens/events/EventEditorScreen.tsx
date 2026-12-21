import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Button, Dialog, Divider, HelperText, Portal, Snackbar, Switch, Text, TextInput, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useForm, Controller} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ensureReminderPermission} from '../../reminders/scheduler';
import {ConflictError} from '../../models/common';
import type {Event, EventInput} from '../../models/event';
import {eventsService} from '../../services/events/eventsService';
import {FieldRow, pickDateTime} from '../../components/DateTimeField';
import {RecurrenceDialog} from '../../components/RecurrenceDialog';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {foldersService, nameOf} from '../../services/organization/organizationService';
import {useKeyboardHeight} from '../../hooks/useKeyboardHeight';
import {ORG_COLORS} from '../../theme/noteColors';
import {computeReminder, inferReminderMode, REMINDER_MODES, type ReminderMode} from '../../utils/reminderPresets';
import {describeRecurrence} from '../../utils/recurrence';
import {combineDateTime, hasDueTime, addCalendarDays, startOfDay} from '../../utils/taskViews';
import {conflictingEventIds, itemsInRange} from '../../utils/events';
import {friendlyError} from '../../utils/firebaseErrors';
import {eventFormSchema, type EventForm} from '../../utils/validation';

type Props = NativeStackScreenProps<MainStackParamList, 'EventEditor'>;

const dateText = (d: Date) => d.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
const timeText = (d: Date) => d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
const dateTimeText = (d: Date) => `${dateText(d)}, ${timeText(d)}`;

export function EventEditorScreen({route, navigation}: Props) {
  const eventId = route.params?.eventId;
  const theme = useTheme();
  const [event, setEvent] = useState<Event | null>(null);
  const [allEvents, setAllEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [e, others] = await Promise.all([eventId ? eventsService.get(eventId) : Promise.resolve(null), eventsService.list()]);
      if (eventId && !e) setError('This event no longer exists.');
      setEvent(e);
      setAllEvents(others);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [eventId]);
  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || (eventId && !event)) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Event not found'}</Text>
        <Button mode="contained" onPress={eventId ? load : () => navigation.goBack()}>{eventId ? 'Retry' : 'Close'}</Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }
  return <Form initial={event} allEvents={allEvents} presetStart={route.params?.start} navigation={navigation} />;
}

function Form({initial, allEvents, presetStart, navigation}: {initial: Event | null; allEvents: Event[]; presetStart?: number; navigation: Props['navigation']}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const editing = !!initial;

  const defaults = useMemo<EventForm>(() => {
    const start = initial?.startAt ?? (presetStart ? new Date(presetStart) : new Date());
    return {
      title: initial?.title ?? '',
      description: initial?.description ?? '',
      startAt: start,
      endAt: initial?.endAt ?? new Date(start.getTime() + 3_600_000),
      allDay: initial?.allDay ?? false,
      location: initial?.location ?? '',
      color: initial?.color ?? ORG_COLORS[0],
      folderId: initial?.folderId ?? null,
      reminderAt: initial?.reminderAt ?? null,
      recurrence: initial?.recurrence ?? null,
    };
  }, [initial, presetStart]);
  const {control, handleSubmit, watch, setValue, formState: {errors, isDirty, isSubmitting}} = useForm<EventForm>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: defaults,
  });
  const v = watch();

  const [reminderMode, setReminderMode] = useState<ReminderMode>(() => inferReminderMode(defaults.reminderAt, defaults.startAt));
  const [customReminder, setCustomReminder] = useState<Date | null>(defaults.reminderAt);
  useEffect(() => {
    const next = computeReminder(reminderMode, v.startAt, customReminder);
    if ((next?.getTime() ?? null) !== (v.reminderAt?.getTime() ?? null)) setValue('reminderAt', next, {shouldDirty: true, shouldValidate: !!next});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderMode, v.startAt, customReminder]);

  const [dlg, setDlg] = useState<'repeat' | 'reminder' | 'discard' | 'folder' | null>(null);
  const org = useOrganization();
  const [banner, setBanner] = useState('');
  const [saving, setSaving] = useState(false);
  const [allowLeave, setAllowLeave] = useState(false);

  useEffect(() => {
    return navigation.addListener('beforeRemove', e => {
      if (allowLeave || !isDirty) return;
      e.preventDefault();
      setDlg('discard');
    });
  }, [navigation, allowLeave, isDirty]);

  const leave = () => {
    setAllowLeave(true);
    setTimeout(() => navigation.goBack(), 0);
  };

  const setStart = (d: Date) => {
    const shift = d.getTime() - v.startAt.getTime();
    setValue('startAt', d, {shouldDirty: true, shouldValidate: true});
    // Keep the duration: moving the start date/time carries the end along with it.
    setValue('endAt', new Date(v.endAt.getTime() + shift), {shouldDirty: true, shouldValidate: true});
  };
  const pickStartDate = () => pickDateTime('date', v.startAt, day => setStart(combineDateTime(day, hasDueTime(v.startAt) ? v.startAt : new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0))));
  const pickStartTime = () => pickDateTime('time', v.startAt, t => setStart(combineDateTime(v.startAt, t)));
  const pickEndDate = () => pickDateTime('date', v.endAt, day => setValue('endAt', combineDateTime(day, hasDueTime(v.endAt) ? v.endAt : v.startAt), {shouldDirty: true, shouldValidate: true}));
  const pickEndTime = () => pickDateTime('time', v.endAt, t => setValue('endAt', combineDateTime(v.endAt, t), {shouldDirty: true, shouldValidate: true}));
  const pickCustomReminder = () =>
    pickDateTime('date', customReminder ?? v.startAt, day =>
      pickDateTime('time', customReminder ?? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0), t => {
        setCustomReminder(combineDateTime(day, t));
        setReminderMode('custom');
      }),
    );

  // Non-blocking same-day conflict check against this event's own current (non-recurring) occurrence.
  const conflictText = useMemo(() => {
    if (v.allDay) return null;
    const dayStart = startOfDay(v.startAt);
    const dayEnd = addCalendarDays(dayStart, 1);
    const others = allEvents.filter(e => e.id !== initial?.id);
    const draft = {id: '__draft__', title: v.title, startAt: v.startAt, endAt: v.endAt, recurrence: null} as Event;
    const items = itemsInRange([...others, draft], [], dayStart, dayEnd);
    const conflicts = conflictingEventIds(items);
    if (!conflicts.has('__draft__')) return null;
    const names = new Set(
      items.filter((it): it is Extract<typeof items[number], {kind: 'event'}> => it.kind === 'event' && conflicts.has(it.event.id) && it.event.id !== '__draft__').map(it => it.event.title || 'Untitled event'),
    );
    return `Conflicts with: ${[...names].join(', ')}`;
  }, [allEvents, v.title, v.startAt, v.endAt, v.allDay, initial]);

  const save = handleSubmit(async f => {
    setSaving(true);
    try {
      const input: EventInput = {
        title: f.title.trim(),
        description: f.description,
        startAt: f.startAt,
        endAt: f.endAt,
        allDay: f.allDay,
        location: f.location,
        color: f.color,
        folderId: f.folderId,
        reminderAt: f.reminderAt,
        recurrence: f.recurrence ? {...f.recurrence, until: f.recurrence.until ?? undefined} : null,
      };
      if (initial) await eventsService.update(initial, input);
      else await eventsService.create(input);
      if (f.reminderAt) await ensureReminderPermission().catch(() => {});
      leave();
    } catch (e) {
      setBanner(e instanceof ConflictError ? 'This event was changed elsewhere. Go back and reopen it to see the latest version.' : friendlyError(e));
    } finally {
      setSaving(false);
    }
  });

  const remove = async () => {
    if (!initial) return;
    setSaving(true);
    try {
      await eventsService.remove(initial);
      leave();
    } catch (e) {
      setBanner(friendlyError(e));
      setSaving(false);
    }
  };

  const reminderLabel = REMINDER_MODES.find(m => m.key === reminderMode)?.label ?? '';
  const reminderText = v.reminderAt ? (reminderMode === 'custom' ? dateTimeText(v.reminderAt) : `${reminderLabel} · ${dateTimeText(v.reminderAt)}`) : undefined;

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header statusBarHeight={insets.top}>
        <Appbar.Action icon="close" onPress={() => navigation.goBack()} testID="event-close" accessibilityLabel="Close" />
        <Appbar.Content title={editing ? 'Edit event' : 'New event'} />
        {editing && <Appbar.Action icon="trash-can-outline" onPress={remove} testID="event-delete" accessibilityLabel="Delete event" />}
        <Button mode="contained" onPress={() => save()} loading={saving || isSubmitting} disabled={saving || isSubmitting} testID="event-save" style={{marginRight: 8}}>Save</Button>
      </Appbar.Header>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal: 16, paddingBottom: (keyboard || insets.bottom) + 24}} style={styles.flex}>
        <Controller
          control={control}
          name="title"
          render={({field: {onChange, onBlur, value}}) => (
            <TextInput disableFullscreenUI mode="outlined" label="Title" value={value} onChangeText={onChange} onBlur={onBlur} error={!!errors.title} maxLength={300} autoFocus={!editing} testID="event-title" style={{marginTop: 8}} />
          )}
        />
        <HelperText type="error" visible={!!errors.title}>{errors.title?.message ?? ' '}</HelperText>
        <Controller
          control={control}
          name="description"
          render={({field: {onChange, onBlur, value}}) => (
            <TextInput disableFullscreenUI mode="outlined" label="Description" value={value} onChangeText={onChange} onBlur={onBlur} multiline numberOfLines={3} testID="event-description" />
          )}
        />
        <Controller
          control={control}
          name="location"
          render={({field: {onChange, onBlur, value}}) => (
            <TextInput disableFullscreenUI mode="outlined" label="Location" value={value} onChangeText={onChange} onBlur={onBlur} maxLength={100} style={{marginTop: 8}} testID="event-location" />
          )}
        />

        <View style={styles.allDayRow}>
          <Text variant="bodyLarge">All day</Text>
          <Switch value={v.allDay} onValueChange={val => setValue('allDay', val, {shouldDirty: true})} testID="event-all-day" />
        </View>

        <Divider style={styles.divider} />
        <FieldRow icon="calendar-start" label="Starts" valueText={dateText(v.startAt)} onPress={pickStartDate} testID="event-start-date" />
        {!v.allDay && <FieldRow icon="clock-start" label="Start time" valueText={timeText(v.startAt)} onPress={pickStartTime} testID="event-start-time" />}
        <FieldRow icon="calendar-end" label="Ends" valueText={dateText(v.endAt)} error={errors.endAt?.message} onPress={pickEndDate} testID="event-end-date" />
        {!v.allDay && <FieldRow icon="clock-end" label="End time" valueText={timeText(v.endAt)} onPress={pickEndTime} testID="event-end-time" />}
        {!!conflictText && (
          <Text variant="labelSmall" style={{color: theme.colors.error, marginLeft: 40, marginTop: 2}} testID="event-conflict-banner">{conflictText}</Text>
        )}

        <FieldRow icon="bell-outline" label="Reminder" valueText={reminderText} error={errors.reminderAt?.message} onPress={() => setDlg('reminder')}
          onClear={() => setReminderMode('none')} testID="event-reminder" />
        <FieldRow icon="repeat" label="Repeat" valueText={v.recurrence ? describeRecurrence(v.recurrence) : undefined} placeholder="Does not repeat" error={errors.recurrence?.message as string | undefined}
          onPress={() => setDlg('repeat')} onClear={() => setValue('recurrence', null, {shouldDirty: true, shouldValidate: true})} testID="event-repeat" />
        <FieldRow icon="folder-outline" label="Folder" valueText={nameOf(org.folders, v.folderId) ?? undefined} placeholder="No folder" onPress={() => setDlg('folder')}
          onClear={() => setValue('folderId', null, {shouldDirty: true})} testID="event-folder" />

        <Divider style={styles.divider} />
        <Text variant="titleSmall" style={styles.section}>Color</Text>
        <View style={styles.swatches}>
          {ORG_COLORS.map(c => (
            <Pressable key={c} onPress={() => setValue('color', c, {shouldDirty: true})} accessibilityLabel={`Color ${c}`} testID={`event-color-${c}`} style={[styles.swatch, {backgroundColor: c, borderColor: v.color === c ? theme.colors.onSurface : 'transparent'}]}>
              {v.color === c && <MaterialDesignIcons name="check" size={18} color="#FFFFFF" />}
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <OrgPickerDialog visible={dlg === 'folder'} title="Folder" noneLabel="No folder" items={org.folders} value={v.folderId} onDismiss={() => setDlg(null)}
        onPick={id => setValue('folderId', id, {shouldDirty: true})}
        onCreate={async (name, c) => { const id = await foldersService.create({name, color: c}); await org.reload(); return id; }} />
      <RecurrenceDialog visible={dlg === 'repeat'} value={v.recurrence ? {...v.recurrence, until: v.recurrence.until ?? null} : null} onDismiss={() => setDlg(null)}
        onSave={r => setValue('recurrence', r, {shouldDirty: true, shouldValidate: true})} />

      <Portal>
        <Dialog visible={dlg === 'reminder'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Reminder</Dialog.Title>
          <Dialog.Content style={{paddingHorizontal: 0}}>
            {REMINDER_MODES.map(m => (
              <Pressable
                key={m.key}
                style={styles.reminderRow}
                testID={`event-reminder-${m.key}`}
                onPress={() => {
                  setDlg(null);
                  if (m.key === 'custom') pickCustomReminder();
                  else setReminderMode(m.key);
                }}>
                <Text>{m.label}</Text>
                {reminderMode === m.key && <MaterialDesignIcons name="check" size={20} color={theme.colors.primary} />}
              </Pressable>
            ))}
          </Dialog.Content>
        </Dialog>
        <Dialog visible={dlg === 'discard'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Discard changes?</Dialog.Title>
          <Dialog.Content><Text>Your edits to this event have not been saved.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Keep editing</Button>
            <Button onPress={() => { setDlg(null); leave(); }} testID="event-discard">Discard</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!banner} onDismiss={() => setBanner('')} duration={6000} action={{label: 'OK', onPress: () => setBanner('')}}>{banner}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  section: {marginTop: 16, marginBottom: 8},
  divider: {marginVertical: 12},
  allDayRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12},
  swatches: {flexDirection: 'row', flexWrap: 'wrap', gap: 10},
  swatch: {width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  reminderRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 24},
});
