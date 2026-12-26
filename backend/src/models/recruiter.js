import { model } from './base.js';

export const Recruiter = model('recruiters', 'user_id', [
  'user_id', 'company_name', 'position', 'website',
]);
