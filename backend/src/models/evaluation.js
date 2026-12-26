import { model } from './base.js';

export const Evaluation = model('evaluations', 'evaluation_id', [
  'application_id', 'compatibility_score', 'skills_score', 'experience_score',
  'education_score', 'semantic_score', 'matched_skills', 'missing_skills', 'explanation', 'decision',
  'override_reason', 'criteria_version',
]);
