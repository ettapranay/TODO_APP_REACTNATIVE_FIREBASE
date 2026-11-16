import {createNavigationContainerRef} from '@react-navigation/native';
import type {MainStackParamList} from './types';

export const navigationRef = createNavigationContainerRef<MainStackParamList>();

/** Opens a task (used when a reminder notification is tapped). Ignored if the main screens are not showing yet. */
export function openTask(taskId: string) {
  if (navigationRef.isReady()) navigationRef.navigate('TaskDetail', {taskId});
}
