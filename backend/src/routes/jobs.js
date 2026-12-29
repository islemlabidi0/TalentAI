const router = require("express").Router();
const { z } = require("zod");
const pool = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth");

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);
const parseId = (raw) => (/^[1-9]\d*$/.test(String(raw)) ? String(raw) : null);
const applySchema = z.object({ cv_id: z.coerce.number().int().positive().optional() });

async function attachRequirements(jobs) {
  if (!jobs.length) return [];
  const { rows } = await pool.query(
    `SELECT jr.job_id, jr.skill_id, s.name AS skill_name, jr.type, jr.min_level, jr.weight
     FROM job_requirements jr
     JOIN skills s ON s.skill_id = jr.skill_id
     WHERE jr.job_id = ANY($1::bigint[])
     ORDER BY jr.type DESC, jr.weight DESC, jr.requirement_id ASC`,
    [jobs.map((j) => j.job_id)]
  );
  const byJob = new Map();
  for (const r of rows) {
    if (!byJob.has(r.job_id)) byJob.set(r.job_id, []);
    byJob.get(r.job_id).push(r);
  }
  return jobs.map((j) => ({ ...j, requirements: byJob.get(j.job_id) || [] }));
}

// GET /api/jobs — List published jobs with keyword/tag/contract/location filters
router.get("/", requireAuth, handle(async (req, res) => {
  const { q, skill, tag, contract_type, location } = req.query;
  const candidateId = req.user.role === "CANDIDATE" ? req.user.id : null;
  const params = [candidateId];
  const conditions = ["j.status = 'PUBLISHED'", "(j.deadline IS NULL OR j.deadline >= CURRENT_DATE)"];

  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(j.title ILIKE ${p} OR j.description ILIKE ${p} OR j.location ILIKE ${p} OR r.company_name ILIKE ${p}
        OR EXISTS (SELECT 1 FROM job_requirements jr JOIN skills s ON s.skill_id = jr.skill_id
                   WHERE jr.job_id = j.job_id AND s.name ILIKE ${p}))`
    );
  }
  const rawSkills = skill || tag;
  if (rawSkills && String(rawSkills).trim()) {
    const names = String(rawSkills).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (names.length > 0) {
      params.push(names);
      conditions.push(
        `EXISTS (SELECT 1 FROM job_requirements jr JOIN skills s ON s.skill_id = jr.skill_id
                 WHERE jr.job_id = j.job_id AND LOWER(s.name) = ANY($${params.length}::text[]))`
      );
    }
  }
  if (contract_type && String(contract_type).trim()) {
    params.push(String(contract_type).trim());
    conditions.push(`LOWER(j.contract_type) = LOWER($${params.length})`);
  }
  if (location && String(location).trim()) {
    params.push(`%${String(location).trim()}%`);
    conditions.push(`j.location ILIKE $${params.length}`);
  }

  const { rows } = await pool.query(
    `SELECT j.job_id, j.title, r.company_name, j.location, j.contract_type, j.deadline,
            LEFT(j.description, 220) AS description,
            (a.application_id IS NOT NULL) AS has_applied, a.status AS application_status
     FROM jobs j
     JOIN recruiters r ON r.user_id = j.recruiter_id
     LEFT JOIN applications a ON a.job_id = j.job_id AND a.candidate_id = $1
     WHERE ${conditions.join(" AND ")}
     ORDER BY j.job_id DESC`,
    params
  );
  res.json({ jobs: await attachRequirements(rows) });
}));

// GET /api/jobs/my-applications — Declared BEFORE /:id
router.get("/my-applications", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT a.application_id, a.job_id, j.title, r.company_name, j.location,
            j.contract_type, a.status, a.applied_at, a.applied_at AS created_at
     FROM applications a
     JOIN jobs j ON j.job_id = a.job_id
     JOIN recruiters r ON r.user_id = j.recruiter_id
     WHERE a.candidate_id = $1
     ORDER BY a.applied_at DESC`,
    [req.user.id]
  );
  res.json({ applications: rows });
}));

// GET /api/jobs/:id — Published job details
router.get("/:id", requireAuth, handle(async (req, res) => {
  const jobId = parseId(req.params.id);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID." });
  const candidateId = req.user.role === "CANDIDATE" ? req.user.id : null;
  const { rows } = await pool.query(
    `SELECT j.job_id, j.title, j.description, j.location, j.contract_type, j.deadline,
            r.company_name, r.website,
            (a.application_id IS NOT NULL) AS has_applied, a.status AS application_status
     FROM jobs j
     JOIN recruiters r ON r.user_id = j.recruiter_id
     LEFT JOIN applications a ON a.job_id = j.job_id AND a.candidate_id = $2
     WHERE j.job_id = $1 AND j.status = 'PUBLISHED'`,
    [jobId, candidateId]
  );
  if (!rows[0]) return res.status(404).json({ error: "Job not found." });
  const [job] = await attachRequirements(rows);
  res.json({ job });
}));

// POST /api/jobs/:id/apply — Submit candidate application (fires M5 triggers)
router.post("/:id/apply", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const jobId = parseId(req.params.id);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID." });
  const parsed = applySchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: "Invalid application payload." });

  const { rows: jobRows } = await pool.query("SELECT job_id FROM jobs WHERE job_id = $1 AND status = 'PUBLISHED' AND (deadline IS NULL OR deadline >= CURRENT_DATE)", [jobId]);
  if (!jobRows[0]) return res.status(404).json({ error: "Job not found or no longer accepting applications." });

  let cvId = parsed.data.cv_id || null;
  if (cvId) {
    const { rows: ownCv } = await pool.query("SELECT cv_id FROM cvs WHERE cv_id = $1 AND candidate_id = $2", [cvId, req.user.id]);
    if (!ownCv[0]) return res.status(400).json({ error: "Selected CV does not belong to your account." });
  } else {
    const { rows: defaultCv } = await pool.query(
      "SELECT cv_id FROM cvs WHERE candidate_id = $1 ORDER BY is_default DESC, uploaded_at DESC LIMIT 1",
      [req.user.id]
    );
    cvId = defaultCv[0]?.cv_id || null;
  }
  if (!cvId) return res.status(400).json({ error: "Please upload a CV in your profile before applying." });

  try {
    const { rows } = await pool.query(
      `INSERT INTO applications (candidate_id, job_id, cv_id, status)
       VALUES ($1, $2, $3, 'SUBMITTED')
       RETURNING application_id, candidate_id, job_id, cv_id, status, applied_at`,
      [req.user.id, jobId, cvId]
    );
    res.status(201).json({ application: rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "You have already applied to this job." });
    throw err;
  }
}));

module.exports = router;
