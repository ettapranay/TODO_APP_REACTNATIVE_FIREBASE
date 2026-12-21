import React from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import type {AuthStackParamList, MainStackParamList} from './types';
import {useAuthStore} from '../store/authStore';
import {useSettingsStore} from '../store/settingsStore';
import {useSyncStore} from '../store/syncStore';
import {SplashScreen} from '../screens/auth/SplashScreen';
import {OnboardingScreen} from '../screens/auth/OnboardingScreen';
import {LoginScreen} from '../screens/auth/LoginScreen';
import {RegisterScreen} from '../screens/auth/RegisterScreen';
import {ForgotPasswordScreen} from '../screens/auth/ForgotPasswordScreen';
import {HomeScreen} from '../screens/dashboard/HomeScreen';
import {ProfileScreen} from '../screens/settings/ProfileScreen';
import {NotesListScreen} from '../screens/notes/NotesListScreen';
import {SearchScreen} from '../screens/search/SearchScreen';
import {OrganizeScreen} from '../screens/organize/OrganizeScreen';
import {TrashScreen} from '../screens/trash/TrashScreen';
import {CollectionDetailScreen} from '../screens/organize/CollectionDetailScreen';
import {TasksScreen} from '../screens/tasks/TasksScreen';
import {TaskDetailScreen} from '../screens/tasks/TaskDetailScreen';
import {TaskEditorScreen} from '../screens/tasks/TaskEditorScreen';
import {CalendarScreen} from '../screens/tasks/CalendarScreen';
import {ChecklistsListScreen} from '../screens/checklists/ChecklistsListScreen';
import {ChecklistEditorScreen} from '../screens/checklists/ChecklistEditorScreen';
import {NoteEditorScreen} from '../screens/notes/NoteEditorScreen';
import {HabitsListScreen} from '../screens/habits/HabitsListScreen';
import {HabitEditorScreen} from '../screens/habits/HabitEditorScreen';
import {HabitDetailScreen} from '../screens/habits/HabitDetailScreen';
import {GoalsListScreen} from '../screens/goals/GoalsListScreen';
import {GoalEditorScreen} from '../screens/goals/GoalEditorScreen';
import {ProjectsListScreen} from '../screens/projects/ProjectsListScreen';
import {KanbanScreen} from '../screens/projects/KanbanScreen';
import {EventEditorScreen} from '../screens/events/EventEditorScreen';
import {CalendarYearScreen} from '../screens/tasks/CalendarYearScreen';
import {LockScreen} from '../screens/auth/LockScreen';
import {SetPinScreen} from '../screens/auth/SetPinScreen';
import {useAppLockStore} from '../store/appLockStore';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainStack = createNativeStackNavigator<MainStackParamList>();

export function RootNavigator() {
  const initializing = useAuthStore(s => s.initializing);
  const user = useAuthStore(s => s.user);
  const hydrated = useSettingsStore(s => s.hydrated);
  const onboardingSeen = useSettingsStore(s => s.onboardingSeen);

  const dbReady = useSyncStore(s => s.ready);
  const appLockEnabled = useSettingsStore(s => s.appLockEnabled);
  const locked = useAppLockStore(s => s.locked);

  if (initializing || !hydrated || (user && !dbReady)) return <SplashScreen />;

  if (user && dbReady && appLockEnabled && locked) return <LockScreen />;

  if (!user) {
    return (
      <AuthStack.Navigator
        initialRouteName={onboardingSeen ? 'Login' : 'Onboarding'}
        screenOptions={{headerShown: false, animation: 'slide_from_right'}}>
        {/* Navigation falls back to the FIRST listed screen when it rebuilds state (e.g. logout after a
            cold start), so the screen order must put the right entry point first. */}
        {!onboardingSeen && <AuthStack.Screen name="Onboarding" component={OnboardingScreen} />}
        <AuthStack.Screen name="Login" component={LoginScreen} />
        {onboardingSeen && <AuthStack.Screen name="Onboarding" component={OnboardingScreen} />}
        <AuthStack.Screen name="Register" component={RegisterScreen} />
        <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      </AuthStack.Navigator>
    );
  }

  return (
    <MainStack.Navigator screenOptions={{animation: 'slide_from_right'}}>
      <MainStack.Screen name="Home" component={HomeScreen} options={{headerShown: false}} />
      <MainStack.Screen name="Notes" component={NotesListScreen} options={{headerShown: false}} />
      <MainStack.Screen name="NoteEditor" component={NoteEditorScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
      <MainStack.Screen name="Checklists" component={ChecklistsListScreen} options={{headerShown: false}} />
      <MainStack.Screen name="ChecklistEditor" component={ChecklistEditorScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
      <MainStack.Screen name="Tasks" component={TasksScreen} options={{headerShown: false}} />
      <MainStack.Screen name="TaskDetail" component={TaskDetailScreen} options={{headerShown: false}} />
      <MainStack.Screen name="TaskEditor" component={TaskEditorScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
      <MainStack.Screen name="Calendar" component={CalendarScreen} options={{headerShown: false}} />
      <MainStack.Screen name="CalendarYear" component={CalendarYearScreen} options={{headerShown: false}} />
      <MainStack.Screen name="EventEditor" component={EventEditorScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
      <MainStack.Screen name="Board" component={KanbanScreen} options={{headerShown: false}} />
      <MainStack.Screen name="Projects" component={ProjectsListScreen} options={{headerShown: false}} />
      <MainStack.Screen name="Habits" component={HabitsListScreen} options={{headerShown: false}} />
      <MainStack.Screen name="HabitEditor" component={HabitEditorScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
      <MainStack.Screen name="HabitDetail" component={HabitDetailScreen} options={{headerShown: false}} />
      <MainStack.Screen name="Goals" component={GoalsListScreen} options={{headerShown: false}} />
      <MainStack.Screen name="GoalEditor" component={GoalEditorScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
      <MainStack.Screen name="Search" component={SearchScreen} options={{headerShown: false, animation: 'fade'}} />
      <MainStack.Screen name="Organize" component={OrganizeScreen} options={{headerShown: false}} />
      <MainStack.Screen name="Trash" component={TrashScreen} options={{headerShown: false}} />
      <MainStack.Screen name="CollectionDetail" component={CollectionDetailScreen} options={{headerShown: false}} />
      <MainStack.Screen name="Profile" component={ProfileScreen} options={{title: 'Profile & settings'}} />
      <MainStack.Screen name="SetPin" component={SetPinScreen} options={{headerShown: false, animation: 'slide_from_bottom'}} />
    </MainStack.Navigator>
  );
}
