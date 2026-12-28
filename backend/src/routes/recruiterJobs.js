const router = require("express").Router();
const { z } = require("zod");
const pool = require("../config/database");
const { requireRole } = require("../middleware/auth");

const STATUSES = ["DRAFT", "PUBLISHED", "CLOSED"];
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);
const parseJobId = (raw) => (/^[1-9]\d*$/.test(String(raw)) ? String(raw) : null);
const emptyToNull = (val) => {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed === "" ? null : trimmed;
};

const requirementSchema = z.object({
  skillId: z.coerce.number().int().positive(),
  type: z.enum(["REQUIRED", "PREFERRED"]),
  minLevel: z.string().trim().max(30).nullish(),
  weight: z.coerce.number().min(0).max(100).default(1),
});

const jobSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
    description: z.string().trim().min(10, "Description must be at least 10 characters"),
    location: z.string().trim().max(150).nullish(),
    contractType: z.string().trim().max(30).nullish(),
    deadline: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Deadline must be YYYY-MM-DD"), z.literal("")]).nullish(),
    status: z.enum(STATUSES).default("DRAFT"),
    preselectThreshold: z.coerce.number().min(0).max(100).default(70),
    borderlineThreshold: z.coerce.number().min(0).max(100).default(50),
    requirements: z.array(requirementSchema).max(50).default([]),
  })
  .refine((d) => d.borderlineThreshold <= d.preselectThreshold, {
    message: "borderlineThreshold must be <= preselectThreshold",
    path: ["borderlineThreshold"],
  });

const statusSchema = z.object({ status: z.enum(STATUSES) });

function dedupeRequirements(list) {
  const bySkill = new Map();
  for (const r of list) {
    bySkill.set(r.skillId, { skillId: r.skillId, type: r.type, minLevel: emptyToNull(r.minLevel), weight: r.weight });
  }
  return [...bySkill.values()];
}

async function insertRequirements(client, jobId, requirements) {
  for (const req of dedupeRequirements(requirements)) {
    await client.query(
      `INSERT INTO job_requirements (job_id, skill_id, type, min_level, weight) VALUES ($1, $2, $3, $4, $5)`,
      [jobId, req.skillId, req.type, req.minLevel, req.weight]
    );
  }
}

async function fetchJobs(db, recruiterId, { status, jobId } = {}) {
  const params = [recruiterId];
  const conditions = ["j.recruiter_id = $1"];
  if (status) { params.push(status); conditions.push(`j.status = $${params.length}`); }
  if (jobId) { params.push(jobId); conditions.push(`j.job_id = $${params.length}`); }

  const { rows: jobs } = await db.query(
    `SELECT j.*, COUNT(a.application_id)::int AS applications_count
     FROM jobs j
     LEFT JOIN applications a ON a.job_id = j.job_id
     WHERE ${conditions.join(" AND ")}
     GROUP BY j.job_id
     ORDER BY j.job_id DESC`,
    params
  );
  if (jobs.length === 0) return [];

  const { rows: reqRows } = await db.query(
    `SELECT jr.*, s.name AS skill_name, s.category AS skill_category
     FROM job_requirements jr
     JOIN skills s ON s.skill_id = jr.skill_id
     WHERE jr.job_id = ANY($1::bigint[])
     ORDER BY jr.requirement_id ASC`,
    [jobs.map((j) => j.job_id)]
  );

  const reqByJob = new Map();
  for (const row of reqRows) {
    if (!reqByJob.has(row.job_id)) reqByJob.set(row.job_id, []);
    reqByJob.get(row.job_id).push(row);
  }
  return jobs.map((job) => ({ ...job, requirements: reqByJob.get(job.job_id) || [] }));
}

router.use(...requireRole("RECRUITER"));

router.get("/", handle(async (req, res) => {
  const { status } = req.query;
  if (status !== undefined && status !== "" && !STATUSES.includes(status)) {
    return res.status(400).json({ error: "Invalid status filter" });
  }
  res.json(await fetchJobs(pool, req.user.id, { status: status || undefined }));
}));

router.get("/:id", handle(async (req, res) => {
  const jobId = parseJobId(req.params.id);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });

  const [job] = await fetchJobs(pool, req.user.id, { jobId });
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(job);
}));

router.post("/", handle(async (req, res) => {
  const parsed = jobSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid job data", details: parsed.error.issues });

  const d = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO jobs (recruiter_id, title, description, location, contract_type, deadline, status, preselect_threshold, borderline_threshold)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING job_id`,
      [req.user.id, d.title, d.description, emptyToNull(d.location), emptyToNull(d.contractType), emptyToNull(d.deadline), d.status, d.preselectThreshold, d.borderlineThreshold]
    );
    const jobId = rows[0].job_id;
    await insertRequirements(client, jobId, d.requirements);
    const [job] = await fetchJobs(client, req.user.id, { jobId });
    await client.query("COMMIT");
    res.status(201).json(job);
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23503") return res.status(400).json({ error: "Invalid skill reference" });
    throw err;
  } finally {
    client.release();
  }
}));

router.put("/:id", handle(async (req, res) => {
  const jobId = parseJobId(req.params.id);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });

  const parsed = jobSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid job data", details: parsed.error.issues });

  const d = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE jobs
       SET title = $1, description = $2, location = $3, contract_type = $4, deadline = $5,
           status = $6, preselect_threshold = $7, borderline_threshold = $8, criteria_version = criteria_version + 1
       WHERE job_id = $9 AND recruiter_id = $10 RETURNING job_id`,
      [d.title, d.description, emptyToNull(d.location), emptyToNull(d.contractType), emptyToNull(d.deadline), d.status, d.preselectThreshold, d.borderlineThreshold, jobId, req.user.id]
    );
    if (!rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Job not found" });
    }
    await client.query("DELETE FROM job_requirements WHERE job_id = $1", [jobId]);
    await insertRequirements(client, jobId, d.requirements);
    const [job] = await fetchJobs(client, req.user.id, { jobId });
    await client.query("COMMIT");
    res.json(job);
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23503") return res.status(400).json({ error: "Invalid skill reference" });
    throw err;
  } finally {
    client.release();
  }
}));

router.patch("/:id/status", handle(async (req, res) => {
  const jobId = parseJobId(req.params.id);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });

  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status", details: parsed.error.issues });

  const { rows } = await pool.query(
    `UPDATE jobs SET status = $1 WHERE job_id = $2 AND recruiter_id = $3 RETURNING job_id`,
    [parsed.data.status, jobId, req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "Job not found" });

  const [job] = await fetchJobs(pool, req.user.id, { jobId });
  res.json(job);
}));

router.delete("/:id", handle(async (req, res) => {
  const jobId = parseJobId(req.params.id);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });

  try {
    const { rowCount } = await pool.query("DELETE FROM jobs WHERE job_id = $1 AND recruiter_id = $2", [jobId, req.user.id]);
    if (rowCount === 0) return res.status(404).json({ error: "Job not found" });
    res.sendStatus(204);
  } catch (err) {
    if (err.code === "23503") return res.status(409).json({ error: "Cannot delete a job with existing applications" });
    throw err;
  }
}));

module.exports = router;
