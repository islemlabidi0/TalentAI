import { model } from './base.js';

export const ApplicationHistory = model('application_history', 'history_id', [
  'application_id', 'status',
]);
