# TalentAI — M5 Integration Guide (for M2, M3, and M4 Owners)

M5 reads **all** M3 and M4 data through a single adapter file: [`backend/m5/adapter.js`](backend/m5/adapter.js).
Switching from demo records to real M3/M4 records does **not** require changing the scoring engine, worker, routes, or M5 pages.

---

## 1. M3 Owner — CV Analysis Contract (`cv_analyses.parsed_data`)

M5 queries the latest `cv_analyses` row with `status = 'COMPLETED'` matching the application's `cv_id` (or the candidate's default/latest CV).

### Expected format (matches what `backend/src/routes/cv.js` already writes)

```json
{
  "name": "Amina Ben Ali",
  "email": "amina@example.com",
  "phone": "+216 20 000 000",
  "location": "Tunis, Tunisia",
  "headline": "Full-Stack Developer React & Node.js",
  "bio": "3+ years building APIs and web apps with PostgreSQL and Docker.",
  "skills": ["React", "Node.js", "PostgreSQL", "Docker"],
  "experience": [
    {
      "position": "Full-Stack Developer",
      "company": "Acme Tech",
      "startDate": "2022-01-01",
      "endDate": "2025-06-30",
      "isCurrent": false,
      "description": "Built REST APIs with Node.js and PostgreSQL."
    }
  ],
  "education": [
    {
      "degree": "Master in Computer Science",
      "institution": "INSAT",
      "field": "Computer Science",
      "startDate": "2020-09-01",
      "endDate": "2022-06-30",
      "description": ""
    }
  ]
}
```

Notes:
- Personal fields (`name`, `email`, `phone`, `location`, `age`, `gender`, `photo`, `nationality`, `address`, `linkedin`, `github`, `portfolio`) are **automatically stripped** by both `adapter.js` and `ml-service/scoring.py`.
- `skills` may be strings (`["React"]`) **or** objects (`[{ "name": "React", "level": "ADVANCED", "years": 3 }]`).
- If a candidate has **no** completed `cv_analyses` row (or a section like `skills` / `education` / `experience` is empty), M5 automatically falls back to M1 profile tables (`candidates`, `candidate_skills`, `education`, `experience`).
- `data_source` in the evaluation detail shows which source was used: `CV_ANALYSIS`, `CV_ANALYSIS+PROFILE_FALLBACK`, or `PROFILE_FALLBACK`.

### How M3 owner tests integration
1. Upload a CV via `POST /api/me/cv/upload` as a candidate.
2. Confirm a row exists:
   ```sql
   SELECT cv_id, status, parsed_data->'skills' AS skills FROM cv_analyses ORDER BY analysis_id DESC LIMIT 3;
   ```
3. Re-score that candidate's application in M5 (`POST /api/m5/jobs/:jobId/rescore`).
4. Check `GET /api/m5/applications/:applicationId/evaluation` -> verify `data_source` starts with `CV_ANALYSIS`.

---

## 2. M4 Owner — Applications & Status Changes Contract

M5 uses PostgreSQL triggers installed by [`backend/m5/schema.sql`](backend/m5/schema.sql) directly on the existing `applications` table. **M4 does not even have to call an M5 endpoint** for automatic scoring or candidate notifications!

### Expected `applications` row (existing schema)

```json
{
  "application_id": 42,
  "candidate_id": 7,
  "job_id": 3,
  "cv_id": 11,
  "status": "SUBMITTED",
  "cover_note": "Interested in this React/Node.js role.",
  "recruiter_note": null,
  "applied_at": "2026-12-28T16:00:00Z"
}
```

### Expected status transition flow
Valid statuses in `schema.sql`: `SUBMITTED`, `UNDER_REVIEW`, `PRESELECTED`, `ACCEPTED`, `REJECTED`, `WITHDRAWN`.

When M4 runs:
1. `INSERT INTO applications (...)` -> trigger `trg_m5_application_insert` automatically:
   - Enqueues `EVALUATE_APPLICATION` in `m5_matching_tasks`.
   - Emits `NEW_APPLICATION` in `m5_notification_events` (notifies the job's recruiter respecting preferences).
2. `UPDATE applications SET status = 'PRESELECTED' WHERE application_id = 42` -> trigger `trg_m5_application_status_notify` automatically:
   - Emits `STATUS_CHANGE` in `m5_notification_events` (notifies the candidate in-app and by email respecting preferences).
3. If M4 records a manual recruiter decision on `evaluations` (setting `override_reason`) or moves `status` to `ACCEPTED`/`REJECTED`/`WITHDRAWN`, M5 **never overwrites** that decision during re-scoring.

### How M4 owner tests integration
1. Insert a real application for a real candidate + published job + CV.
2. Within ~5 seconds (while backend is running), check:
   ```sql
   SELECT * FROM m5_matching_tasks ORDER BY task_id DESC LIMIT 5;
   SELECT application_id, compatibility_score, decision, criteria_version FROM evaluations ORDER BY evaluation_id DESC LIMIT 5;
   ```
3. Update the application's status (`UPDATE applications SET status = 'UNDER_REVIEW' WHERE application_id = ...`).
4. Check `GET /api/m5/notifications` as the candidate -> a status-change notification appears (and email preview prints in the backend console if `email_enabled = true`).

---

## 3. M2 Owner — Status Note

- **Already working:** `PUT /api/recruiter/jobs/:id` already increments `jobs.criteria_version = criteria_version + 1`. M5's trigger `trg_m5_job_criteria_rescore` listens for that change and automatically enqueues `RESCORE_JOB`.
- **Still needed from M2:** Public/candidate job search & browse endpoint (`GET /api/jobs`) and candidate job browse page (not built by M5).
