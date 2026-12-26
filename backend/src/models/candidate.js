import { model } from './base.js';

export const Candidate = model('candidates', 'user_id', [
  'user_id', 'phone', 'location', 'headline',
]);
