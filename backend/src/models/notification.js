import { model } from './base.js';

export const Notification = model('notifications', 'notification_id', [
  'user_id', 'message', 'is_read',
]);
