import { model } from './base.js';

export const JobRequirement = model('job_requirements', 'requirement_id', [
  'job_id', 'skill_id', 'type', 'min_level', 'weight',
]);
