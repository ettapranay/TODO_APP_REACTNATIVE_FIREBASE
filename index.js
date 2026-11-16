/**
 * @format
 */

import { AppRegistry } from 'react-native';
import notifee from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';
import { handleReminderEvent } from './src/reminders/events';

// Notification buttons (Mark done / Snooze) pressed while the app is closed run here.
notifee.onBackgroundEvent(event => handleReminderEvent(event));

AppRegistry.registerComponent(appName, () => App);
