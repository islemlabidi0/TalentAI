import { model } from './base.js';

export const CvAnalysis = model('cv_analyses', 'analysis_id', [
  'cv_id', 'status', 'parsed_data', 'ats_score', 'issues', 'recommendations',
]);
