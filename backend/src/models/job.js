import { model } from './base.js';

export const Job = model('jobs', 'job_id', [
  'recruiter_id', 'title', 'description', 'location', 'contract_type', 'deadline', 'status',
  'criteria_version', 'preselect_threshold', 'borderline_threshold',
]);
