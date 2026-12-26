import { model } from './base.js';

export const Application = model('applications', 'application_id', [
  'candidate_id', 'job_id', 'cv_id', 'status', 'cover_note', 'recruiter_note',
]);
