const pool = require("../src/config/database");
const adapter = require("./adapter");
const scoringClient = require("./scoringClient");
const { notifyUser, processNotificationEvents } = require("./notifications");

const FINAL_STATUSES = new Set(["ACCEPTED", "REJECTED", "WITHDRAWN"]);

let timer = null;
let running = false;

async function isManuallyLocked(db, applicationId, applicationStatus) {
  if (FINAL_STATUSES.has(applicationStatus)) return true;
  const { rows } = await db.query(
    `SELECT e.override_reason, m.manual_locked
     FROM applications a
     LEFT JOIN evaluations e ON e.application_id = a.application_id
     LEFT JOIN m5_evaluation_meta m ON m.application_id = a.application_id
     WHERE a.application_id = $1`,
    [applicationId]
  );
  const row = rows[0];
  if (!row) return false;
  return Boolean(row.manual_locked) || Boolean(row.override_reason && String(row.override_reason).trim());
}

/**
 * Evaluate one application via ml-service and persist results into `evaluations`
 * and `m5_evaluation_meta`. NEVER overwrites a recruiter's manual decision.
 */
async function evaluateOneApplication(db, applicationId, { notify = true } = {}) {
  const app = await adapter.getApplicationForScoring(db, applicationId);
  if (!app) {
    throw new Error(`Application ${applicationId} not found`);
  }

  const job = await adapter.getJobCriteriaForScoring(db, app.job_id);
  if (!job) {
    throw new Error(`Job ${app.job_id} not found`);
  }

  const candidateData = await adapter.getCandidateData(db, app.candidate_id, app.cv_id);
  const result = await scoringClient.scoreCandidateForJob(candidateData.payload, job);

  const locked = await isManuallyLocked(db, applicationId, app.status);

  const client = await db.connect();
  try {
    await client.query("BEGIN");

    if (locked) {
      // Update scores & explanation for transparency, but NEVER overwrite decision or override_reason
      await client.query(
        `INSERT INTO evaluations (
           application_id, compatibility_score, skills_score, experience_score,
           education_score, semantic_score, matched_skills, missing_skills,
           explanation, decision, criteria_version
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (application_id) DO UPDATE SET
           compatibility_score = EXCLUDED.compatibility_score,
           skills_score        = EXCLUDED.skills_score,
           experience_score    = EXCLUDED.experience_score,
           education_score     = EXCLUDED.education_score,
           semantic_score      = EXCLUDED.semantic_score,
           matched_skills      = EXCLUDED.matched_skills,
           missing_skills      = EXCLUDED.missing_skills,
           explanation         = EXCLUDED.explanation,
           criteria_version    = EXCLUDED.criteria_version`,
        [
          applicationId,
          result.compatibility_score,
          result.skills_score,
          result.experience_score,
          result.education_score,
          result.semantic_score,
          JSON.stringify(result.matched_skills || []),
          JSON.stringify(result.missing_skills || []),
          result.explanation,
          result.decision,
          job.criteria_version,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO evaluations (
           application_id, compatibility_score, skills_score, experience_score,
           education_score, semantic_score, matched_skills, missing_skills,
           explanation, decision, criteria_version
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (application_id) DO UPDATE SET
           compatibility_score = EXCLUDED.compatibility_score,
           skills_score        = EXCLUDED.skills_score,
           experience_score    = EXCLUDED.experience_score,
           education_score     = EXCLUDED.education_score,
           semantic_score      = EXCLUDED.semantic_score,
           matched_skills      = EXCLUDED.matched_skills,
           missing_skills      = EXCLUDED.missing_skills,
           explanation         = EXCLUDED.explanation,
           decision            = EXCLUDED.decision,
           criteria_version    = EXCLUDED.criteria_version`,
        [
          applicationId,
          result.compatibility_score,
          result.skills_score,
          result.experience_score,
          result.education_score,
          result.semantic_score,
          JSON.stringify(result.matched_skills || []),
          JSON.stringify(result.missing_skills || []),
          result.explanation,
          result.decision,
          job.criteria_version,
        ]
      );
    }

    await client.query(
      `INSERT INTO m5_evaluation_meta (
         application_id, missed_eliminatory, eliminatory_alert, breakdown,
         data_source, scored_at
       ) VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (application_id) DO UPDATE SET
         missed_eliminatory = EXCLUDED.missed_eliminatory,
         eliminatory_alert  = EXCLUDED.eliminatory_alert,
         breakdown          = EXCLUDED.breakdown,
         data_source        = EXCLUDED.data_source,
         scored_at          = NOW()`,
      [
        applicationId,
        JSON.stringify(result.missed_eliminatory || []),
        Boolean(result.eliminatory_alert),
        JSON.stringify(result.breakdown || {}),
        candidateData.dataSource,
      ]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (notify) {
    const alertNote = result.eliminatory_alert ? " (eliminatory alert — review required)" : "";
    await notifyUser(db, {
      userId: app.recruiter_id,
      eventType: "EVALUATION_READY",
      title: result.eliminatory_alert ? "Candidate Review Required" : "Candidate Evaluation Ready",
      message: `${app.candidate_name} scored ${result.compatibility_score}/100 for "${app.job_title}"${alertNote}.`,
      link: `/m5.html?tab=detail&applicationId=${applicationId}`,
    });
  }

  return { applicationId, locked, dataSource: candidateData.dataSource, result };
}

async function claimNextTask(db, ignoreNextRunAt = false) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const whereClause = ignoreNextRunAt
      ? "status = 'PENDING'"
      : "status = 'PENDING' AND next_run_at <= NOW()";
    const { rows } = await client.query(
      `SELECT *
       FROM m5_matching_tasks
       WHERE ${whereClause}
       ORDER BY task_id ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`
    );
    const task = rows[0];
    if (!task) {
      await client.query("COMMIT");
      return null;
    }
    const { rows: updated } = await client.query(
      `UPDATE m5_matching_tasks
       SET status = 'PROCESSING', attempts = attempts + 1, locked_at = NOW(), updated_at = NOW()
       WHERE task_id = $1
       RETURNING *`,
      [task.task_id]
    );
    await client.query("COMMIT");
    return updated[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function processSingleTask(db, task) {
  try {
    if (task.task_type === "EVALUATE_APPLICATION") {
      await evaluateOneApplication(db, task.application_id, { notify: true });
    } else if (task.task_type === "RESCORE_JOB") {
      const apps = await adapter.getJobApplications(db, task.job_id);
      for (const a of apps) {
        await evaluateOneApplication(db, a.application_id, { notify: false });
      }
    } else {
      throw new Error(`Unknown task_type: ${task.task_type}`);
    }

    await db.query(
      `UPDATE m5_matching_tasks
       SET status = 'COMPLETED', last_error = NULL, locked_at = NULL, updated_at = NOW()
       WHERE task_id = $1`,
      [task.task_id]
    );
    return { taskId: task.task_id, status: "COMPLETED" };
  } catch (err) {
    const attempts = Number(task.attempts);
    const maxAttempts = Number(task.max_attempts || process.env.M5_MAX_ATTEMPTS || 3);
    const exhausted = attempts >= maxAttempts;
    const backoffSeconds = Math.min(60, attempts * 5);

    if (exhausted) {
      await db.query(
        `UPDATE m5_matching_tasks
         SET status = 'FAILED', last_error = $2, locked_at = NULL, updated_at = NOW()
         WHERE task_id = $1`,
        [task.task_id, err.message]
      );
      console.error(`[m5:worker] Task #${task.task_id} (${task.task_type}) permanently FAILED after ${attempts} attempt(s): ${err.message}`);
      return { taskId: task.task_id, status: "FAILED", attempts, error: err.message };
    } else {
      await db.query(
        `UPDATE m5_matching_tasks
         SET status = 'PENDING',
             last_error = $2,
             locked_at = NULL,
             next_run_at = NOW() + make_interval(secs => $3),
             updated_at = NOW()
         WHERE task_id = $1`,
        [task.task_id, err.message, backoffSeconds]
      );
      console.warn(`[m5:worker] Task #${task.task_id} failed (attempt ${attempts}/${maxAttempts}), retrying in ${backoffSeconds}s: ${err.message}`);
      return { taskId: task.task_id, status: "RETRY_SCHEDULED", attempts, error: err.message };
    }
  }
}

async function runOnce({ maxTasks = 20, ignoreNextRunAt = false, db = pool } = {}) {
  if (running) return { skipped: true, processed: [], eventsProcessed: 0 };
  running = true;
  const processed = [];
  let eventsProcessed = 0;
  try {
    eventsProcessed = await processNotificationEvents(db, 50);
    for (let i = 0; i < maxTasks; i++) {
      const task = await claimNextTask(db, ignoreNextRunAt);
      if (!task) break;
      processed.push(await processSingleTask(db, task));
    }
    return { skipped: false, processed, eventsProcessed };
  } finally {
    running = false;
  }
}

function startWorker() {
  if (timer) return;
  const intervalMs = Math.max(1000, Number(process.env.M5_WORKER_INTERVAL_MS || 5000));
  console.log(`✓ M5 background worker started (interval=${intervalMs}ms, maxAttempts=${process.env.M5_MAX_ATTEMPTS || 3})`);
  // Initial kick shortly after startup
  setTimeout(() => {
    runOnce().catch((err) => console.error("[m5:worker] error:", err.message));
  }, 500);
  timer = setInterval(() => {
    runOnce().catch((err) => console.error("[m5:worker] error:", err.message));
  }, intervalMs);
  if (typeof timer.unref === "function") timer.unref();
}

function stopWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = {
  evaluateOneApplication,
  runOnce,
  startWorker,
  stopWorker,
};
