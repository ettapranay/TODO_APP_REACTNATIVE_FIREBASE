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
  Profile: undefined;
};
