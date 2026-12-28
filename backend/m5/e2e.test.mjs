/**
 * TalentAI M5 — End-to-End Test Suite
 *
 * Requires:
 *   - Backend server running on http://localhost:5000
 *   - Python ML scoring service running on http://127.0.0.1:8000
 *   - Fresh demo data seeded via: node backend/m5/seed-demo.js --with-users
 *
 * Run with:
 *   node backend/m5/e2e.test.mjs
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("dotenv").config({ path: new URL("../.env", import.meta.url) });
const { Pool } = require("pg");
const worker = require("./worker.js");

const API = process.env.E2E_API_URL || "http://127.0.0.1:5000";
const DEMO_PW = process.env.DEMO_PASSWORD || "DemoPass123!";
const REC1_EMAIL = "recruiter.demo@demo.talentai.local";
const REC2_EMAIL = "recruiter2.demo@demo.talentai.local";
const CAND1_EMAIL = "amina.demo@demo.talentai.local";
const CAND4_EMAIL = "mehdi.demo@demo.talentai.local";

async function req(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json", "X-Requested-With": "fetch" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: res.status, json, text };
}

async function login(email, password = DEMO_PW) {
  const r = await req("/api/auth/login", { method: "POST", body: { email, password } });
  assert.equal(r.status, 200, `Login failed for ${email}: ${r.text}`);
  return r.json;
}

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, status: "PASS" });
    console.log(`  PASS: ${name}`);
  } catch (err) {
    results.push({ name, status: "FAIL", error: err.message });
    console.error(`  FAIL: ${name} -> ${err.message}`);
  }
}

const db = new Pool({ connectionString: process.env.DATABASE_URL });

try {
  console.log("Running M5 E2E tests against", API);

  const rec1 = await login(REC1_EMAIL);
  const rec2 = await login(REC2_EMAIL);
  const cand1 = await login(CAND1_EMAIL);
  const cand4 = await login(CAND4_EMAIL);

  let demoJobId;
  let topAppId;
  let secondAppId;
  let fallbackAppId;

  await test("1. Health check (DB + Python ML service online)", async () => {
    const r = await req("/api/m5/health");
    assert.equal(r.status, 200);
    assert.equal(r.json.status, "ok");
    assert.equal(r.json.mlService.ok, true);
  });

  await test("2. Process queued tasks & auto-evaluate new demo applications", async () => {
    const jobsRes = await req("/api/m5/jobs", { token: rec1.accessToken });
    assert.equal(jobsRes.status, 200);
    const job = jobsRes.json.find((j) => j.title.includes("[Demo]"));
    assert.ok(job, "Expected demo job for recruiter 1 (did you run seed-demo.js --with-users?)");
    demoJobId = job.job_id;

    let rankRes;
    for (let attempt = 0; attempt < 20; attempt++) {
      await req("/api/m5/tasks/process", { method: "POST", body: { ignoreNextRunAt: true }, token: rec1.accessToken });
      rankRes = await req(`/api/m5/jobs/${demoJobId}/ranking`, { token: rec1.accessToken });
      assert.equal(rankRes.status, 200);
      if (rankRes.json.ranking.length >= 3 && rankRes.json.ranking.every((r) => typeof r.compatibility_score === "number")) {
        break;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    assert.ok(rankRes.json.ranking.length >= 3, "Expected >= 3 demo applications");
    for (const row of rankRes.json.ranking) {
      assert.equal(typeof row.compatibility_score, "number", "Every application must be scored");
    }
    topAppId = rankRes.json.ranking[0].application_id;
    secondAppId = rankRes.json.ranking[1].application_id;
    const fb = rankRes.json.ranking.find((r) => r.data_source === "PROFILE_FALLBACK");
    assert.ok(fb, "Expected at least one application using PROFILE_FALLBACK");
    fallbackAppId = fb.application_id;
  });

  await test("3. Ranking is ordered by compatibility_score DESC", async () => {
    const r = await req(`/api/m5/jobs/${demoJobId}/ranking`, { token: rec1.accessToken });
    const scores = r.json.ranking.map((x) => x.compatibility_score);
    for (let i = 1; i < scores.length; i++) {
      assert.ok(scores[i - 1] >= scores[i], `Scores not descending: ${scores}`);
    }
  });

  await test("4. Score detail & explanation available + CV_ANALYSIS vs PROFILE_FALLBACK", async () => {
    const det = await req(`/api/m5/applications/${topAppId}/evaluation`, { token: rec1.accessToken });
    assert.equal(det.status, 200);
    assert.ok(det.json.evaluation.explanation.includes("Overall score:"));
    assert.equal(det.json.evaluation.data_source.startsWith("CV_ANALYSIS"), true);

    const fbDet = await req(`/api/m5/applications/${fallbackAppId}/evaluation`, { token: rec1.accessToken });
    assert.equal(fbDet.status, 200);
    assert.equal(fbDet.json.evaluation.data_source, "PROFILE_FALLBACK");
  });

  await test("5. Personal data invariance (changing name/location yields identical score)", async () => {
    const before = await req(`/api/m5/applications/${topAppId}/evaluation`, { token: rec1.accessToken });
    const scoreBefore = before.json.evaluation.compatibility_score;
    const candId = before.json.application.candidate_id;

    const orig = (await db.query("SELECT full_name FROM users WHERE user_id = $1", [candId])).rows[0];
    await db.query("UPDATE users SET full_name = 'Completely Different Name' WHERE user_id = $1", [candId]);
    await db.query("UPDATE candidates SET location = 'Mars Colony 99' WHERE user_id = $1", [candId]);
    try {
      const re = await worker.evaluateOneApplication(db, topAppId, { notify: false });
      assert.equal(re.result.compatibility_score, scoreBefore);
    } finally {
      await db.query("UPDATE users SET full_name = $1 WHERE user_id = $2", [orig.full_name, candId]);
      await db.query("UPDATE candidates SET location = 'Tunis, Tunisia' WHERE user_id = $1", [candId]);
    }
  });

  await test("6. Eliminatory criterion missing forces BORDERLINE (human review) + alert", async () => {
    const critBefore = await req(`/api/m5/jobs/${demoJobId}/criteria`, { token: rec1.accessToken });
    assert.equal(critBefore.status, 200);
    const dockerReq = critBefore.json.requirements.find((r) => r.skill_name === "Docker");
    assert.ok(dockerReq, "Docker requirement expected on demo job");

    // Set min_years=15 eliminatory so all candidates miss it
    const upd = await req(`/api/m5/jobs/${demoJobId}/criteria?runNow=true`, {
      method: "PUT",
      token: rec1.accessToken,
      body: {
        min_years: 15,
        experience_eliminatory: true,
        education_level: "Bachelor",
        education_fields: ["Computer Science", "Software Engineering"],
        education_eliminatory: false,
        skill_flags: [{ skill_id: dockerReq.skill_id, is_eliminatory: true }],
      },
    });
    assert.equal(upd.status, 200);

    let rankAfter;
    for (let attempt = 0; attempt < 15; attempt++) {
      await req("/api/m5/tasks/process", { method: "POST", body: { ignoreNextRunAt: true }, token: rec1.accessToken });
      rankAfter = await req(`/api/m5/jobs/${demoJobId}/ranking`, { token: rec1.accessToken });
      if (rankAfter.json.ranking.every((x) => x.eliminatory_alert === true && x.decision === "BORDERLINE")) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    assert.ok(rankAfter.json.ranking.every((x) => x.eliminatory_alert === true && x.decision === "BORDERLINE"));

    // Restore original criteria
    await req(`/api/m5/jobs/${demoJobId}/criteria?runNow=true`, {
      method: "PUT",
      token: rec1.accessToken,
      body: {
        min_years: 2,
        experience_eliminatory: false,
        education_level: "Bachelor",
        education_fields: ["Computer Science", "Software Engineering"],
        education_eliminatory: false,
        skill_flags: [{ skill_id: dockerReq.skill_id, is_eliminatory: false }],
      },
    });
  });

  await test("7. Manual decision override is NEVER overwritten by re-scoring", async () => {
    const ov = await req(`/api/m5/applications/${secondAppId}/decision`, {
      method: "PATCH",
      token: rec1.accessToken,
      body: {
        decision: "PRESELECTED",
        override_reason: "Strong portfolio reviewed manually by lead recruiter",
        application_status: "UNDER_REVIEW",
      },
    });
    assert.equal(ov.status, 200);

    await req(`/api/m5/jobs/${demoJobId}/rescore`, { method: "POST", body: { runNow: true }, token: rec1.accessToken });
    const after = await req(`/api/m5/applications/${secondAppId}/evaluation`, { token: rec1.accessToken });
    assert.equal(after.json.evaluation.decision, "PRESELECTED");
    assert.equal(after.json.evaluation.manual_locked, true);
    assert.ok(after.json.evaluation.override_reason.includes("Strong portfolio"));
  });

  await test("8. Access control: 401 unauthenticated, 403 candidate, 403 other recruiter", async () => {
    const noAuth = await req(`/api/m5/jobs/${demoJobId}/ranking`);
    assert.equal(noAuth.status, 401);

    const candTry = await req(`/api/m5/jobs/${demoJobId}/ranking`, { token: cand1.accessToken });
    assert.equal(candTry.status, 403);

    const rec2Try = await req(`/api/m5/jobs/${demoJobId}/ranking`, { token: rec2.accessToken });
    assert.equal(rec2Try.status, 403);
  });

  await test("9. Notifications: status change notifies candidate & mark-as-read works", async () => {
    const notifList = await req("/api/m5/notifications", { token: cand1.accessToken });
    // Trigger status change on cand1's application if needed
    const appRow = (await db.query(
      "SELECT application_id FROM applications WHERE candidate_id = $1 AND job_id = $2",
      [cand1.user.id, demoJobId]
    )).rows[0];
    await req(`/api/m5/applications/${appRow.application_id}/decision`, {
      method: "PATCH",
      token: rec1.accessToken,
      body: {
        decision: "PRESELECTED",
        override_reason: "Invited to technical interview",
        application_status: "PRESELECTED",
      },
    });

    const after = await req("/api/m5/notifications", { token: cand1.accessToken });
    assert.equal(after.status, 200);
    assert.ok(after.json.notifications.length >= 1, "Candidate should have status change notification");
    const firstUnread = after.json.notifications.find((n) => !n.is_read) || after.json.notifications[0];
    const mark = await req(`/api/m5/notifications/${firstUnread.notification_id}/read`, {
      method: "PATCH",
      token: cand1.accessToken,
    });
    assert.equal(mark.status, 200);
    assert.equal(mark.json.is_read, true);
    void notifList;
  });

  await test("10. Notification preferences: valid save succeeds, invalid rejected (400)", async () => {
    const bad = await req("/api/m5/preferences", {
      method: "PUT",
      token: cand1.accessToken,
      body: { in_app_enabled: "yes", email_enabled: true },
    });
    assert.equal(bad.status, 400);

    const good = await req("/api/m5/preferences", {
      method: "PUT",
      token: cand1.accessToken,
      body: { in_app_enabled: true, email_enabled: false },
    });
    assert.equal(good.status, 200);
    assert.equal(good.json.email_enabled, false);

    // Restore default
    await req("/api/m5/preferences", {
      method: "PUT",
      token: cand1.accessToken,
      body: { in_app_enabled: true, email_enabled: true },
    });
  });

  await test("11. Talent pool: add/remove applicant succeeds, non-applicant refused (403)", async () => {
    const deny = await req("/api/m5/talent-pool", {
      method: "POST",
      token: rec1.accessToken,
      body: { candidateId: Number(cand4.user.id), note: "Should fail" },
    });
    assert.equal(deny.status, 403);

    const add = await req("/api/m5/talent-pool", {
      method: "POST",
      token: rec1.accessToken,
      body: { candidateId: Number(cand1.user.id), note: "Top React/Node candidate" },
    });
    assert.equal(add.status, 201);

    const list = await req("/api/m5/talent-pool", { token: rec1.accessToken });
    assert.ok(list.json.some((p) => String(p.candidate_id) === String(cand1.user.id)));

    const del = await req(`/api/m5/talent-pool/${cand1.user.id}`, {
      method: "DELETE",
      token: rec1.accessToken,
    });
    assert.equal(del.status, 204);
  });

  await test("12. Task retry: unreachable ML service retries 3 times then marks FAILED", async () => {
    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = "http://127.0.0.1:19999"; // closed port
    const { rows } = await db.query(
      `INSERT INTO m5_matching_tasks (task_type, application_id, job_id, status, attempts, max_attempts)
       VALUES ('EVALUATE_APPLICATION', $1, $2, 'PENDING', 0, 3)
       RETURNING task_id`,
      [topAppId, demoJobId]
    );
    const taskId = rows[0].task_id;
    try {
      for (let i = 0; i < 3; i++) {
        await worker.runOnce({ maxTasks: 1, ignoreNextRunAt: true, db });
      }
      const { rows: finalRows } = await db.query("SELECT status, attempts, last_error FROM m5_matching_tasks WHERE task_id = $1", [taskId]);
      assert.equal(finalRows[0].status, "FAILED");
      assert.equal(finalRows[0].attempts, 3);
      assert.ok(finalRows[0].last_error && /fetch failed|ECONNREFUSED|abort/i.test(finalRows[0].last_error), `Unexpected error: ${finalRows[0].last_error}`);
    } finally {
      process.env.ML_SERVICE_URL = prevUrl;
      await db.query("DELETE FROM m5_matching_tasks WHERE task_id = $1", [taskId]);
    }
  });

  await test("13. Ranking quality metrics endpoint (US-1014)", async () => {
    const r = await req("/api/m5/metrics", {
      method: "POST",
      token: rec1.accessToken,
      body: {
        k: 3,
        threshold: 2,
        items: [
          { id: 1, system_score: 91, human_relevance: 3 },
          { id: 2, system_score: 68, human_relevance: 2 },
          { id: 3, system_score: 35, human_relevance: 0 },
        ],
      },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.ndcg_at_k, 1);
    assert.equal(r.json.spearman, 1);
  });

  const failed = results.filter((r) => r.status === "FAIL");
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exitCode = 1;
} finally {
  await db.end();
}
