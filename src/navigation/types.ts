import type {TaskView} from '../utils/taskViews';

export type AuthStackParamList = {
  Onboarding: undefined;
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type MainStackParamList = {
  Home: undefined;
  Notes: {view?: 'all' | 'archive' | 'trash'} | undefined;
  NoteEditor: {noteId?: string} | undefined;
  Checklists: undefined;
  ChecklistEditor: {checklistId?: string} | undefined;
  Habits: undefined;
  HabitEditor: {habitId?: string} | undefined;
  HabitDetail: {habitId: string};
  Goals: undefined;
  GoalEditor: {goalId?: string} | undefined;
  Tasks: {view?: TaskView} | undefined;
  TaskDetail: {taskId: string};
  /** `dueDate` (ms) presets the due day of a new task (used by the calendar). */
  TaskEditor: {taskId?: string; dueDate?: number} | undefined;
  /** `date` (ms) is the initially selected day; `view` is the initially selected calendar view (defaults to month). */
  Calendar: {date?: number; view?: 'month' | 'week' | 'day' | 'agenda'} | undefined;
  CalendarYear: {date?: number} | undefined;
  EventEditor: {eventId?: string; start?: number} | undefined;
  Board: undefined;
  Projects: undefined;
  /** `folderId`: start with the search limited to this folder. */
  Search: {folderId?: string} | undefined;
  Organize: {tab?: 'folders' | 'categories'} | undefined;
  Trash: undefined;
  CollectionDetail: {kind: 'folder' | 'category' | 'project'; id: string};
  Profile: undefined;
  SetPin: {mode?: 'create' | 'change'} | undefined;
};
