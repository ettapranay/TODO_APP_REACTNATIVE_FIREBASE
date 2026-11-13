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
  Tasks: {view?: TaskView} | undefined;
  TaskDetail: {taskId: string};
  /** `dueDate` (ms) presets the due day of a new task (used by the calendar). */
  TaskEditor: {taskId?: string; dueDate?: number} | undefined;
  Calendar: undefined;
  /** `folderId`: start with the search limited to this folder. */
  Search: {folderId?: string} | undefined;
  Organize: {tab?: 'folders' | 'categories'} | undefined;
  Trash: undefined;
  CollectionDetail: {kind: 'folder' | 'category'; id: string};
  Profile: undefined;
};
