# TalentAI — M5 (Matching & Notifications): Detailed Implementation Report

This document explains everything built for **Module 5 (M5: Matching & Notifications)** in TalentAI, how it integrates with M1 and M2 without modifying teammates' logic, and how it prepares clean contracts for M3 and M4.

---

## 1. Why Test 6 Failed on the Second Run (Important Note)

Your `pytest` run passed **11/11**, and `e2e.test.mjs` passed **12/13** because `e2e.test.mjs` was run on demo rows that already had **Test 7's manual decision lock** (`manual_locked = true`) from an earlier run.

- Because M5 **never overwrites a manual decision**, setting an eliminatory criterion (`min_years = 15`) on a manually locked application updates `eliminatory_alert = true`, while keeping the recruiter's locked `decision = 'PRESELECTED'`.
- Running `e2e.test.mjs` on fresh demo data resets that state:
  ```powershell
  node backend/m5/seed-demo.js --clean
  node backend/m5/seed-demo.js --with-users
  node backend/m5/e2e.test.mjs
  ```

---

## 2. Architecture Overview

```
┌─────────────────────────┐      HTTP (/api/m5/*)      ┌──────────────────────────┐
│  React M5 Frontend      │ ─────────────────────────► │  Express Backend (:5000) │
│  frontend/m5.html       │                            │  backend/m5/routes.js    │
│  (:5174)                │                            │  + M1 auth & M2 jobs     │
└─────────────────────────┘                            └────────────┬─────────────┘
                                                                    │
                     ┌──────────────────────────────────────────────┼───────────────────────┐
                     │                                              ▼                       │
                     │                                   ┌──────────────────────┐           │
                     │                                   │ PostgreSQL (:5433)   │           │
                     │                                   │ talentai_dev         │           │
                     │                                   │ + M5 triggers        │           │
                     │                                   └──────────┬───────────┘           │
                     │                                              │                       │
                     ▼                                              ▼                       │
       ┌──────────────────────────┐                    ┌────────────────────────┐           │
       │  M5 Background Worker    │ ◄── adapter.js ──► │  m5_matching_tasks     │           │
       │  backend/m5/worker.js    │                    │  m5_notification_events│           │
       └─────────────┬────────────┘                    └────────────────────────┘           │
                     │ HTTP POST /score                                                     │
                     ▼                                                                      │
       ┌──────────────────────────┐                                                         │
       │  Python ML Service       │                                                         │
       │  ml-service/app.py       │                                                         │
       │  (:8000, stdlib only)    │                                                         │
       └──────────────────────────┘                                                         │
```

---

## 3. Database Changes

### Teammate Fix (Approved)
- **[backend/src/migrate.js](backend/src/migrate.js)**: Removed the broken read of missing `backend/db/add-missing-tables.sql` so `npm run migrate` succeeds on `backend/db/schema.sql`.
- **[backend/server.js](backend/server.js)**: Mounted M5 routes at `/api/m5` and started `startM5Worker()` on boot.

### M5-Owned Schema (`backend/m5/schema.sql` & `backend/m5/migrate.js`)
M5 never alters M1/M2/M3/M4 table definitions. It adds only M5-owned tables and triggers:

| Object | Purpose |
| --- | --- |
| `m5_job_criteria` | Stores optional `min_years`, `experience_eliminatory`, `education_level`, `education_fields`, and `education_eliminatory` per job. |
| `m5_job_skill_flags` | Stores per-skill `is_eliminatory` flag (default `FALSE`), configurable by the recruiter in M5. |
| `m5_matching_tasks` | Persistent background queue (`EVALUATE_APPLICATION`, `RESCORE_JOB`) with `attempts`, `max_attempts = 3`, `next_run_at`, `last_error`, and `status` (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`). |
| `m5_evaluation_meta` | Stores `missed_eliminatory`, `eliminatory_alert`, `breakdown`, `data_source`, `manual_decision`, and `manual_locked`. |
| `m5_talent_pool` | Stores recruiter-saved candidates (`UNIQUE (recruiter_id, candidate_id)`). |
| `m5_notification_preferences` | Per-user toggles: `in_app_enabled`, `email_enabled`, `events_new_application`, `events_evaluation_ready`, `events_status_change`. |
| `m5_notification_meta` | Extra `event_type`, `title`, and `link` joined to the team's `notifications` table. |
| `m5_notification_events` | Outbox populated by DB triggers on `applications` so M4 writes automatically trigger notifications. |
| `m5_demo_records` | Tracks IDs created by `seed-demo.js` so `--clean` removes **only** demo data. |
| `trg_m5_application_insert` | On `INSERT INTO applications`, automatically queues `EVALUATE_APPLICATION` and emits `NEW_APPLICATION`. |
| `trg_m5_application_status_notify` | On `UPDATE OF status ON applications`, emits `STATUS_CHANGE` to notify the candidate. |
| `trg_m5_job_criteria_rescore` | On `UPDATE OF criteria_version ON jobs`, automatically queues `RESCORE_JOB` if applications exist. |

---

## 4. Python ML Scoring Service (`ml-service/`)

Built using **only the Python standard library** (`http.server`, `json`, `math`, `re`, `unicodedata`, `datetime`), with `pytest` installed only in `ml-service/.venv` for unit testing.

### Scoring Formula (`ml-service/scoring.py`)
$$\text{compatibility\_score} = 0.40 \cdot S_{\text{skills}} + 0.25 \cdot S_{\text{experience}} + 0.15 \cdot S_{\text{education}} + 0.20 \cdot S_{\text{semantic}}$$

1. **Personal Data Exclusion (US-1011):**
   - `strip_personal_data()` removes `name`, `full_name`, `age`, `birth_date`, `gender`, `sex`, `photo`, `avatar`, `nationality`, `address`, `location`, `phone`, `email`, `linkedin`, `github`, `portfolio`, etc. (while preserving `skills[].name`).
   - `_scrub_tokens()` also strips literal occurrences of personal strings from free text before computing text similarity.
2. **Skills (40%):**
   - Weighted match over `job_requirements` (`weight` per skill; normalized aliases like `Node.js` / `PostgreSQL`).
   - If candidate skill `level` is below `min_level`, partial credit is awarded (`max(0.25, cand_rank / min_rank)`).
   - If a job has no skill requirements, `skills_score = 100`.
3. **Experience (25%):**
   - Computes total years from `experience` date intervals, **merging overlapping date ranges** so concurrent jobs are not double-counted.
   - If `min_years` is unset (`null` or `<= 0`), `experience_score = 100` (not penalized).
   - Otherwise `min(100, (cand_years / min_years) * 100)`.
4. **Education (15%):**
   - Maps degree titles (`High School` → 1, `Associate/BTS/DUT` → 2, `Bachelor/Licence` → 3, `Master/Engineering` → 4, `PhD/Doctorat` → 5).
   - If `education_level` is unset, `education_score = 100`.
   - If `education_fields` are provided, combines 70% degree level + 30% field match.
5. **Text Similarity (20%):**
   - Shared-words cosine similarity (with English + French stop-word removal) between the scrubbed CV text and job title/description/requirements.
6. **Decision & Eliminatory Rules:**
   - Uses each job's `preselect_threshold` (default `70`) and `borderline_threshold` (default `50`).
   - If any enabled eliminatory criterion is missed, decision is forced to **`BORDERLINE` ("To review")** with an alert in `explanation`.

### Ranking Quality Metrics (`ml-service/metrics.py`)
- Computes `NDCG@k`, `Precision@k`, `MRR`, and `Spearman` rank correlation via `POST /metrics`.

---

## 5. Backend M5 (`backend/m5/`)

- **Single Integration Adapter (`adapter.js`):**
  - Reads M3 `cv_analyses.parsed_data` (`status = 'COMPLETED'`) first.
  - Falls back to M1 profile tables (`candidates`, `candidate_skills`, `education`, `experience`) if no CV analysis exists or if individual sections are empty, recording `data_source` (`CV_ANALYSIS`, `CV_ANALYSIS+PROFILE_FALLBACK`, or `PROFILE_FALLBACK`).
  - Reads M4 `applications` and `application_history`.
- **Background Worker (`worker.js`):**
  - Polls `m5_matching_tasks` using `FOR UPDATE SKIP LOCKED`.
  - Retries failed tasks up to **3 attempts** with backoff, then marks `status = 'FAILED'` with `last_error`.
  - Never overwrites manual decisions (`evaluations.override_reason`, `m5_evaluation_meta.manual_locked`, or finalized statuses `ACCEPTED` / `REJECTED` / `WITHDRAWN`).
- **Notifications (`notifications.js`):**
  - Reuses the team's `notifications` table and `src/utils/mailer.js` (printing emails to the backend console when SMTP is not configured).
  - Checks `m5_notification_preferences` before creating in-app notifications or sending emails.
- **API Routes (`routes.js`, mounted at `/api/m5`):**
  - `GET /api/m5/health`
  - `GET /api/m5/notifications`, `PATCH /api/m5/notifications/:id/read`, `POST /api/m5/notifications/read-all`
  - `GET /api/m5/preferences`, `PUT /api/m5/preferences`
  - `GET /api/m5/jobs`, `GET /api/m5/jobs/:jobId/criteria`, `PUT /api/m5/jobs/:jobId/criteria`
  - `POST /api/m5/jobs/:jobId/rescore`, `GET /api/m5/jobs/:jobId/ranking`
  - `GET /api/m5/applications/:applicationId/evaluation`, `PATCH /api/m5/applications/:applicationId/decision`
  - `GET /api/m5/talent-pool`, `POST /api/m5/talent-pool`, `DELETE /api/m5/talent-pool/:candidateId`
  - `GET /api/m5/tasks`, `POST /api/m5/tasks/process`, `POST /api/m5/metrics`

---

## 6. Frontend M5 (`frontend/src/m5/`)

Served separately on `http://localhost:5174` via `frontend/m5.html` and `frontend/vite.m5.config.js` (no teammate frontend files modified):
- **Login Screen:** Reuses M1 `/api/auth/login` and `/api/auth/refresh`.
- **Ranking Tab:** Job selector, decision filter, ranked candidate table, score & sub-score summary, data-source badges, and collapsible **Matching Criteria** editor (for `min_years`, `education_level`, `education_fields`, and per-skill eliminatory toggles).
- **Score Detail Tab:** 4 sub-score progress bars, matched/missing skills, full explanation text, manual decision override form (locks decision and updates status), and status history timeline.
- **Talent Pool Tab:** View and remove saved candidates (adding is restricted to candidates who applied to the recruiter's jobs).
- **Tasks & Metrics Tab:** View background task queue/attempts/errors, trigger a manual worker pass, and compute ranking quality metrics.
- **Notification Bell & Notifications Tab:** Unread count badge, dropdown popover, mark-as-read, and mark-all-read.
- **Settings Tab:** Manage in-app, email, and per-event notification preferences.

---

## 7. Demo Data & Documentation

- **[backend/m5/seed-demo.js](backend/m5/seed-demo.js)**: Never runs automatically. Supports attaching demo M3/M4 records to existing real M1/M2 rows, `--with-users` for a fresh dev DB, and `--clean` to remove only demo records.
- **[README_M5.md](README_M5.md)**: Setup, run, and test instructions for M5.
- **[INTEGRATION_M5.md](INTEGRATION_M5.md)**: Step-by-step data contracts and verification SQL/API checks for M2, M3, and M4 owners.
