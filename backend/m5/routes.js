const router = require("express").Router();
const { z } = require("zod");
const pool = require("../src/config/database");
const { requireAuth, requireRole } = require("../src/middleware/auth");
const adapter = require("./adapter");
const scoringClient = require("./scoringClient");
const { getPreferences } = require("./notifications");
const worker = require("./worker");

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);
const parseId = (raw) => (/^[1-9]\d*$/.test(String(raw)) ? String(raw) : null);

async function assertRecruiterOwnsJob(jobId, recruiterId) {
  const { rows } = await pool.query(
    "SELECT job_id, recruiter_id, title, criteria_version, preselect_threshold, borderline_threshold FROM jobs WHERE job_id = $1",
    [jobId]
  );
  if (!rows[0]) return { error: 404, message: "Job not found" };
  if (String(rows[0].recruiter_id) !== String(recruiterId)) {
    return { error: 403, message: "Forbidden: you do not own this job" };
  }
  return { job: rows[0] };
}

// ============================================================
// Health
// ============================================================
router.get("/health", handle(async (req, res) => {
  const dbCheck = await pool.query("SELECT 1 AS ok");
  const ml = await scoringClient.checkMlHealth();
  res.json({
    status: dbCheck.rows[0]?.ok === 1 ? "ok" : "degraded",
    mlService: ml,
  });
}));

// ============================================================
// Notifications & Preferences (any authenticated user)
// ============================================================
router.get("/notifications", requireAuth, handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT n.notification_id, n.user_id, n.message, n.is_read, n.created_at,
            m.event_type, m.title, m.link
     FROM notifications n
     LEFT JOIN m5_notification_meta m ON m.notification_id = n.notification_id
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC, n.notification_id DESC
     LIMIT 100`,
    [req.user.id]
  );
  const unreadCount = rows.filter((r) => !r.is_read).length;
  res.json({ notifications: rows, unreadCount });
}));

router.patch("/notifications/:id/read", requireAuth, handle(async (req, res) => {
  const notifId = parseId(req.params.id);
  if (!notifId) return res.status(400).json({ error: "Invalid notification ID" });
  const { rows } = await pool.query(
    `UPDATE notifications SET is_read = TRUE
     WHERE notification_id = $1 AND user_id = $2
     RETURNING *`,
    [notifId, req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "Notification not found" });
  res.json(rows[0]);
}));

router.post("/notifications/read-all", requireAuth, handle(async (req, res) => {
  const { rowCount } = await pool.query(
    "UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE",
    [req.user.id]
  );
  res.json({ updated: rowCount });
}));

const preferencesSchema = z.object({
  in_app_enabled: z.boolean(),
  email_enabled: z.boolean(),
  events_new_application: z.boolean().optional(),
  events_evaluation_ready: z.boolean().optional(),
  events_status_change: z.boolean().optional(),
}).strict();

router.get("/preferences", requireAuth, handle(async (req, res) => {
  res.json(await getPreferences(pool, req.user.id));
}));

router.put("/preferences", requireAuth, handle(async (req, res) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid preferences payload", details: parsed.error.issues });
  }
  const current = await getPreferences(pool, req.user.id);
  const d = parsed.data;
  const { rows } = await pool.query(
    `UPDATE m5_notification_preferences
     SET in_app_enabled = $1,
         email_enabled = $2,
         events_new_application = $3,
         events_evaluation_ready = $4,
         events_status_change = $5,
         updated_at = NOW()
     WHERE user_id = $6
     RETURNING *`,
    [
      d.in_app_enabled,
      d.email_enabled,
      d.events_new_application ?? current.events_new_application,
      d.events_evaluation_ready ?? current.events_evaluation_ready,
      d.events_status_change ?? current.events_status_change,
      req.user.id,
    ]
  );
  res.json(rows[0]);
}));

// ============================================================
// Recruiter-only endpoints (strictly scoped to own jobs)
// ============================================================
router.get("/jobs", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT j.job_id, j.title, j.location, j.contract_type, j.status,
            j.criteria_version, j.preselect_threshold, j.borderline_threshold,
            c.min_years, c.experience_eliminatory, c.education_level, c.education_eliminatory,
            COUNT(DISTINCT a.application_id)::int AS applications_count,
            COUNT(DISTINCT e.evaluation_id)::int AS evaluated_count,
            COUNT(DISTINCT CASE WHEN m.eliminatory_alert THEN m.application_id END)::int AS alerts_count
     FROM jobs j
     LEFT JOIN m5_job_criteria c ON c.job_id = j.job_id
     LEFT JOIN applications a ON a.job_id = j.job_id
     LEFT JOIN evaluations e ON e.application_id = a.application_id
     LEFT JOIN m5_evaluation_meta m ON m.application_id = a.application_id
     WHERE j.recruiter_id = $1
     GROUP BY j.job_id, c.min_years, c.experience_eliminatory, c.education_level, c.education_eliminatory
     ORDER BY j.job_id DESC`,
    [req.user.id]
  );
  res.json(rows);
}));

router.get("/jobs/:jobId/criteria", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const jobId = parseId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });
  const check = await assertRecruiterOwnsJob(jobId, req.user.id);
  if (check.error) return res.status(check.error).json({ error: check.message });
  const criteria = await adapter.getJobCriteriaForScoring(pool, jobId);
  res.json(criteria);
}));

const criteriaSchema = z.object({
  min_years: z.number().min(0).max(50).nullable().optional(),
  experience_eliminatory: z.boolean().default(false),
  education_level: z.string().trim().max(30).nullable().optional(),
  education_fields: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  education_eliminatory: z.boolean().default(false),
  skill_flags: z.array(
    z.object({
      skill_id: z.coerce.number().int().positive(),
      is_eliminatory: z.boolean(),
    })
  ).default([]),
});

router.put("/jobs/:jobId/criteria", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const jobId = parseId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });
  const check = await assertRecruiterOwnsJob(jobId, req.user.id);
  if (check.error) return res.status(check.error).json({ error: check.message });

  const parsed = criteriaSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid criteria payload", details: parsed.error.issues });
  }
  const d = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO m5_job_criteria (
         job_id, min_years, experience_eliminatory, education_level,
         education_fields, education_eliminatory, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,NOW())
       ON CONFLICT (job_id) DO UPDATE SET
         min_years              = EXCLUDED.min_years,
         experience_eliminatory = EXCLUDED.experience_eliminatory,
         education_level        = EXCLUDED.education_level,
         education_fields       = EXCLUDED.education_fields,
         education_eliminatory  = EXCLUDED.education_eliminatory,
         updated_at             = NOW()`,
      [
        jobId,
        d.min_years ?? null,
        d.experience_eliminatory,
        d.education_level || null,
        JSON.stringify(d.education_fields || []),
        d.education_eliminatory,
      ]
    );

    for (const sf of d.skill_flags) {
      await client.query(
        `INSERT INTO m5_job_skill_flags (job_id, skill_id, is_eliminatory, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (job_id, skill_id) DO UPDATE SET
           is_eliminatory = EXCLUDED.is_eliminatory,
           updated_at = NOW()`,
        [jobId, sf.skill_id, sf.is_eliminatory]
      );
    }

    // Bump criteria_version so trigger enqueues RESCORE_JOB automatically
    await client.query(
      "UPDATE jobs SET criteria_version = criteria_version + 1 WHERE job_id = $1",
      [jobId]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Trigger an immediate best-effort worker pass if requested
  if (req.query.runNow === "true") {
    await worker.runOnce({ maxTasks: 5, ignoreNextRunAt: true });
  }

  const updated = await adapter.getJobCriteriaForScoring(pool, jobId);
  res.json(updated);
}));

router.post("/jobs/:jobId/rescore", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const jobId = parseId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });
  const check = await assertRecruiterOwnsJob(jobId, req.user.id);
  if (check.error) return res.status(check.error).json({ error: check.message });

  const { rows } = await pool.query(
    `INSERT INTO m5_matching_tasks (task_type, job_id, payload, status, attempts, max_attempts)
     VALUES ('RESCORE_JOB', $1, $2, 'PENDING', 0, $3)
     RETURNING *`,
    [jobId, JSON.stringify({ trigger: "manual", requested_by: req.user.id }), Number(process.env.M5_MAX_ATTEMPTS || 3)]
  );

  let runResult = null;
  if (req.body?.runNow !== false) {
    runResult = await worker.runOnce({ maxTasks: 5, ignoreNextRunAt: true });
  }
  res.status(202).json({ task: rows[0], runResult });
}));

router.get("/jobs/:jobId/ranking", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const jobId = parseId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: "Invalid job ID" });
  const check = await assertRecruiterOwnsJob(jobId, req.user.id);
  if (check.error) return res.status(check.error).json({ error: check.message });

  const decisionFilter = req.query.decision ? String(req.query.decision).toUpperCase() : null;
  const params = [jobId, req.user.id];
  let whereExtra = "";
  if (decisionFilter && ["PRESELECTED", "BORDERLINE", "REJECTED"].includes(decisionFilter)) {
    params.push(decisionFilter);
    whereExtra = ` AND e.decision = $${params.length}`;
  }

  const { rows } = await pool.query(
    `SELECT a.application_id, a.candidate_id, a.job_id, a.cv_id, a.status AS application_status,
            a.applied_at, a.recruiter_note,
            u.full_name AS candidate_name, u.email AS candidate_email,
            c.headline AS candidate_headline,
            e.evaluation_id, e.compatibility_score, e.skills_score, e.experience_score,
            e.education_score, e.semantic_score, e.decision, e.override_reason,
            e.criteria_version,
            COALESCE(m.eliminatory_alert, FALSE) AS eliminatory_alert,
            COALESCE(m.missed_eliminatory, '[]'::jsonb) AS missed_eliminatory,
            COALESCE(m.manual_locked, FALSE) AS manual_locked,
            m.manual_decision, m.data_source, m.scored_at,
            (tp.pool_id IS NOT NULL) AS in_talent_pool
     FROM applications a
     JOIN users u ON u.user_id = a.candidate_id
     JOIN candidates c ON c.user_id = a.candidate_id
     LEFT JOIN evaluations e ON e.application_id = a.application_id
     LEFT JOIN m5_evaluation_meta m ON m.application_id = a.application_id
     LEFT JOIN m5_talent_pool tp ON tp.recruiter_id = $2 AND tp.candidate_id = a.candidate_id
     WHERE a.job_id = $1${whereExtra}
     ORDER BY e.compatibility_score DESC NULLS LAST, a.applied_at ASC`,
    params
  );

  res.json({
    job: check.job,
    ranking: rows.map((r) => ({
      ...r,
      compatibility_score: r.compatibility_score !== null ? Number(r.compatibility_score) : null,
      skills_score: r.skills_score !== null ? Number(r.skills_score) : null,
      experience_score: r.experience_score !== null ? Number(r.experience_score) : null,
      education_score: r.education_score !== null ? Number(r.education_score) : null,
      semantic_score: r.semantic_score !== null ? Number(r.semantic_score) : null,
    })),
  });
}));

router.get("/applications/:applicationId/evaluation", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const applicationId = parseId(req.params.applicationId);
  if (!applicationId) return res.status(400).json({ error: "Invalid application ID" });

  const app = await adapter.getApplicationForScoring(pool, applicationId);
  if (!app) return res.status(404).json({ error: "Application not found" });
  if (String(app.recruiter_id) !== String(req.user.id)) {
    return res.status(403).json({ error: "Forbidden: you do not own this application's job" });
  }

  const { rows } = await pool.query(
    `SELECT e.*, m.missed_eliminatory, m.eliminatory_alert, m.breakdown,
            m.data_source, m.manual_decision, m.manual_locked, m.scored_at,
            (tp.pool_id IS NOT NULL) AS in_talent_pool
     FROM applications a
     LEFT JOIN evaluations e ON e.application_id = a.application_id
     LEFT JOIN m5_evaluation_meta m ON m.application_id = a.application_id
     LEFT JOIN m5_talent_pool tp ON tp.recruiter_id = $2 AND tp.candidate_id = a.candidate_id
     WHERE a.application_id = $1`,
    [applicationId, req.user.id]
  );

  const history = await adapter.getApplicationHistory(pool, applicationId);
  const evalRow = rows[0] || null;
  res.json({
    application: {
      application_id: app.application_id,
      job_id: app.job_id,
      job_title: app.job_title,
      candidate_id: app.candidate_id,
      candidate_name: app.candidate_name,
      candidate_email: app.candidate_email,
      status: app.status,
      cover_note: app.cover_note,
      recruiter_note: app.recruiter_note,
      applied_at: app.applied_at,
      in_talent_pool: Boolean(evalRow?.in_talent_pool),
    },
    evaluation: evalRow?.evaluation_id
      ? {
          ...evalRow,
          compatibility_score: Number(evalRow.compatibility_score),
          skills_score: Number(evalRow.skills_score),
          experience_score: Number(evalRow.experience_score),
          education_score: Number(evalRow.education_score),
          semantic_score: Number(evalRow.semantic_score),
        }
      : null,
    history,
  });
}));

const manualDecisionSchema = z.object({
  decision: z.enum(["PRESELECTED", "BORDERLINE", "REJECTED"]),
  override_reason: z.string().trim().min(3, "Please provide a short reason").max(500),
  application_status: z.enum(["UNDER_REVIEW", "PRESELECTED", "ACCEPTED", "REJECTED"]).optional(),
  recruiter_note: z.string().trim().max(1000).optional(),
});

router.patch("/applications/:applicationId/decision", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const applicationId = parseId(req.params.applicationId);
  if (!applicationId) return res.status(400).json({ error: "Invalid application ID" });

  const app = await adapter.getApplicationForScoring(pool, applicationId);
  if (!app) return res.status(404).json({ error: "Application not found" });
  if (String(app.recruiter_id) !== String(req.user.id)) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const parsed = manualDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid decision data", details: parsed.error.issues });
  }
  const d = parsed.data;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query(
      `UPDATE evaluations
       SET decision = $1, override_reason = $2
       WHERE application_id = $3`,
      [d.decision, d.override_reason, applicationId]
    );
    if (rowCount === 0) {
      await client.query(
        `INSERT INTO evaluations (application_id, decision, override_reason, criteria_version)
         VALUES ($1, $2, $3, $4)`,
        [applicationId, d.decision, d.override_reason, app.criteria_version]
      );
    }

    await client.query(
      `INSERT INTO m5_evaluation_meta (application_id, manual_decision, manual_locked, scored_at)
       VALUES ($1, $2, TRUE, NOW())
       ON CONFLICT (application_id) DO UPDATE SET
         manual_decision = EXCLUDED.manual_decision,
         manual_locked = TRUE`,
      [applicationId, d.decision]
    );

    if (d.application_status) {
      await adapter.updateApplicationStatus(client, applicationId, d.application_status, d.recruiter_note);
    } else if (d.recruiter_note !== undefined) {
      await client.query(
        "UPDATE applications SET recruiter_note = $1 WHERE application_id = $2",
        [d.recruiter_note, applicationId]
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Process status-change notification event right away
  await worker.runOnce({ maxTasks: 0 });

  res.json({ ok: true, application_id: applicationId, decision: d.decision, manual_locked: true });
}));

// ============================================================
// Talent Pool (US-1013)
// ============================================================
router.get("/talent-pool", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT tp.pool_id, tp.candidate_id, tp.source_job_id, tp.note, tp.added_at,
            u.full_name AS candidate_name, u.email AS candidate_email,
            c.headline, c.location,
            j.title AS source_job_title,
            (SELECT MAX(e.compatibility_score)
             FROM applications a
             JOIN evaluations e ON e.application_id = a.application_id
             JOIN jobs jj ON jj.job_id = a.job_id
             WHERE a.candidate_id = tp.candidate_id AND jj.recruiter_id = tp.recruiter_id) AS best_score
     FROM m5_talent_pool tp
     JOIN users u ON u.user_id = tp.candidate_id
     JOIN candidates c ON c.user_id = tp.candidate_id
     LEFT JOIN jobs j ON j.job_id = tp.source_job_id
     WHERE tp.recruiter_id = $1
     ORDER BY tp.added_at DESC`,
    [req.user.id]
  );
  res.json(rows.map((r) => ({ ...r, best_score: r.best_score !== null ? Number(r.best_score) : null })));
}));

const poolAddSchema = z.object({
  candidateId: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
});

router.post("/talent-pool", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const parsed = poolAddSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid candidateId", details: parsed.error.issues });
  }
  const { candidateId, note } = parsed.data;
  const sourceJobId = await adapter.hasCandidateAppliedToRecruiter(pool, req.user.id, candidateId);
  if (!sourceJobId) {
    return res.status(403).json({ error: "Forbidden: candidate has never applied to any of your jobs" });
  }
  const { rows } = await pool.query(
    `INSERT INTO m5_talent_pool (recruiter_id, candidate_id, source_job_id, note)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (recruiter_id, candidate_id) DO UPDATE SET
       note = COALESCE(EXCLUDED.note, m5_talent_pool.note)
     RETURNING *`,
    [req.user.id, candidateId, sourceJobId, note || null]
  );
  res.status(201).json(rows[0]);
}));

router.delete("/talent-pool/:candidateId", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const candidateId = parseId(req.params.candidateId);
  if (!candidateId) return res.status(400).json({ error: "Invalid candidate ID" });
  const { rowCount } = await pool.query(
    "DELETE FROM m5_talent_pool WHERE recruiter_id = $1 AND candidate_id = $2",
    [req.user.id, candidateId]
  );
  if (rowCount === 0) return res.status(404).json({ error: "Candidate not found in talent pool" });
  res.sendStatus(204);
}));

// ============================================================
// Background Tasks Observability & Ranking Metrics (US-1014)
// ============================================================
router.get("/tasks", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.task_id, t.task_type, t.application_id, t.job_id, t.status,
            t.attempts, t.max_attempts, t.next_run_at, t.last_error,
            t.created_at, t.updated_at, j.title AS job_title
     FROM m5_matching_tasks t
     LEFT JOIN jobs j ON j.job_id = t.job_id
     WHERE j.recruiter_id = $1
     ORDER BY t.task_id DESC
     LIMIT 100`,
    [req.user.id]
  );
  res.json(rows);
}));

router.post("/tasks/process", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const result = await worker.runOnce({ maxTasks: 20, ignoreNextRunAt: Boolean(req.body?.ignoreNextRunAt) });
  res.json(result);
}));

const metricsSchema = z.object({
  items: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).optional(),
      system_score: z.number(),
      human_relevance: z.number(),
    })
  ).min(1),
  k: z.number().int().positive().default(5),
  threshold: z.number().default(1),
});

router.post("/metrics", ...requireRole("RECRUITER"), handle(async (req, res) => {
  const parsed = metricsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid metrics payload", details: parsed.error.issues });
  }
  const result = await scoringClient.computeRankingMetrics(parsed.data.items, parsed.data.k, parsed.data.threshold);
  res.json(result);
}));

module.exports = router;
