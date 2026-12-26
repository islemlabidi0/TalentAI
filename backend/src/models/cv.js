import { model } from './base.js';

export const Cv = model('cvs', 'cv_id', [
  'candidate_id', 'file_name', 'file_key', 'is_default',
]);
