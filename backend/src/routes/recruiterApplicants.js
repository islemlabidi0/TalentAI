const router = require("express").Router();
const pool = require("../config/database");
const { requireRole } = require("../middleware/auth");

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);
const parseId = (raw) => (/^[1-9]\d*$/.test(String(raw)) ? String(raw) : null);

router.use(...requireRole("RECRUITER"));

// GET /api/recruiter/jobs/:jobId/applicants — List applicants for a recruiter's job
router.get("/:jobId/applicants", handle(async (req, res) => {
  const jobId = parseId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID." });

  const { rows: jobRows } = await pool.query(
    `SELECT job_id, title, location, contract_type, status
     FROM jobs
     WHERE job_id = $1 AND recruiter_id = $2`,
    [jobId, req.user.id]
  );
  if (!jobRows[0]) return res.status(404).json({ error: "Job not found." });

  const { rows: applicants } = await pool.query(
    `SELECT a.application_id, a.candidate_id, u.full_name, u.email,
            c.headline, c.location, a.status, a.applied_at,
            cv.file_name AS cv_file_name,
            COALESCE(ARRAY_AGG(DISTINCT s.name) FILTER (WHERE s.name IS NOT NULL), '{}') AS skills
     FROM applications a
     JOIN users u ON u.user_id = a.candidate_id
     JOIN candidates c ON c.user_id = a.candidate_id
     LEFT JOIN cvs cv ON cv.cv_id = a.cv_id
     LEFT JOIN candidate_skills cs ON cs.candidate_id = a.candidate_id
     LEFT JOIN skills s ON s.skill_id = cs.skill_id
     WHERE a.job_id = $1
     GROUP BY a.application_id, a.candidate_id, u.full_name, u.email,
              c.headline, c.location, a.status, a.applied_at, cv.file_name
     ORDER BY a.applied_at DESC`,
    [jobId]
  );

  res.json({ job: jobRows[0], applicants });
}));

// GET /api/recruiter/jobs/:jobId/applicants/:candidateId — Full applicant profile
router.get("/:jobId/applicants/:candidateId", handle(async (req, res) => {
  const jobId = parseId(req.params.jobId);
  const candidateId = parseId(req.params.candidateId);
  if (!jobId || !candidateId) return res.status(400).json({ error: "Invalid ID parameter." });

  const { rows: appRows } = await pool.query(
    `SELECT a.application_id, a.status, a.applied_at, a.applied_at AS created_at,
            a.cv_id, cv.file_name AS cv_file_name, ca.ats_score
     FROM applications a
     JOIN jobs j ON j.job_id = a.job_id
     LEFT JOIN cvs cv ON cv.cv_id = a.cv_id
     LEFT JOIN cv_analyses ca ON ca.cv_id = a.cv_id
     WHERE a.job_id = $1 AND a.candidate_id = $2 AND j.recruiter_id = $3`,
    [jobId, candidateId, req.user.id]
  );
  if (!appRows[0]) return res.status(404).json({ error: "Applicant not found for this job." });

  const [profileRes, skillsRes, expRes, eduRes] = await Promise.all([
    pool.query(
      `SELECT u.full_name, u.email, c.phone, c.location, c.headline,
              c.bio, c.linkedin, c.github, c.portfolio
       FROM users u
       JOIN candidates c ON c.user_id = u.user_id
       WHERE u.user_id = $1`,
      [candidateId]
    ),
    pool.query(
      `SELECT s.name, s.category, cs.level, cs.years
       FROM candidate_skills cs
       JOIN skills s ON s.skill_id = cs.skill_id
       WHERE cs.candidate_id = $1
       ORDER BY cs.years DESC NULLS LAST, s.name ASC`,
      [candidateId]
    ),
    pool.query(
      `SELECT company, position, location, start_date, end_date, is_current, description
       FROM experience
       WHERE candidate_id = $1
       ORDER BY is_current DESC, start_date DESC`,
      [candidateId]
    ),
    pool.query(
      `SELECT institution, degree, field, start_date, end_date, description
       FROM education
       WHERE candidate_id = $1
       ORDER BY start_date DESC`,
      [candidateId]
    ),
  ]);

  const application = {
    ...appRows[0],
    ats_score: appRows[0].ats_score !== null ? Number(appRows[0].ats_score) : null,
  };

  res.json({
    profile: profileRes.rows[0] || null,
    application,
    skills: skillsRes.rows,
    experience: expRes.rows,
    education: eduRes.rows,
  });
}));

module.exports = router;
