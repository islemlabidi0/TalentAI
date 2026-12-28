# TalentAI — M5 (Matching & Notifications)

Built as an isolated, cleanly integrated module reusing the team's existing M1 authentication (`src/middleware/auth.js`), PostgreSQL pool (`src/config/database.js`), mailer (`src/utils/mailer.js`), and existing `evaluations` / `notifications` tables.

## Architecture

- **`ml-service/`** — Python standard-library HTTP scoring microservice (`http://127.0.0.1:8000`)
  - `scoring.py`: Bias-free matching engine (Skills 40%, Experience 25%, Education 15%, Text similarity 20%).
  - `metrics.py`: Ranking quality metrics (`NDCG@k`, `Precision@k`, `MRR`, `Spearman`).
  - `app.py`: `ThreadingHTTPServer` exposing `/health`, `/score`, `/score/batch`, `/metrics`.
  - `test_scoring.py`: `pytest` unit & HTTP test suite (run via `ml-service/.venv`).
- **`backend/m5/`** — Express module mounted at `/api/m5`
  - `schema.sql` / `migrate.js`: M5-owned extension tables + automatic DB triggers on `applications` and `jobs.criteria_version`.
  - `adapter.js`: **Single adapter** reading M3 (`cv_analyses.parsed_data`, with fallback to M1 profile) and M4 (`applications`, `application_history`).
  - `scoringClient.js`: HTTP client calling `ml-service`.
  - `worker.js`: Background task processor with 3 retries then `FAILED` status (`FOR UPDATE SKIP LOCKED`).
  - `notifications.js`: In-app + email notifications honoring user preferences.
  - `routes.js`: Recruiter-scoped ranking, score detail, criteria/eliminatory flags, manual override, talent pool, tasks, metrics, notifications, and preferences.
  - `seed-demo.js`: Separate demo seed script (`--with-users` or attaching to existing real M1/M2 rows, plus `--clean`).
  - `e2e.test.mjs`: End-to-end verification suite.
- **`frontend/src/m5/`** — M5 pages integrated directly into the main React app (`http://localhost:5173`, matching M1/M2 styling and shared navbar):
  - `/recruiter/matching`, `/recruiter/matching/:applicationId`, `/recruiter/talent-pool`, `/notifications`, `/settings`.

## Scoring Rules

- **Weights:** Skills `40%`, Experience `25%`, Education `15%`, Text similarity `20%` (shared-words cosine similarity, EN/FR stop words).
- **Unset criteria:** If a job omits `min_years`, `education_level`, or skill requirements, that sub-score defaults to `100` (not penalized) and is noted in the explanation.
- **Thresholds:** Uses each job's `preselect_threshold` (default `70`) and `borderline_threshold` (default `50`).
- **Eliminatory criteria:** Off by default; stored in `m5_job_criteria` and `m5_job_skill_flags`. Any missed eliminatory criterion forces decision = `BORDERLINE` ("To review") with an alert.
- **Personal data exclusion:** `name`, `age`, `gender`, `photo`, `nationality`, `address`, contact info, and social URLs are stripped in **both** `adapter.js` and `ml-service/scoring.py`.
- **Manual decision lock:** Recruiter overrides (`override_reason` / `manual_locked`) and finalized application statuses (`ACCEPTED`, `REJECTED`, `WITHDRAWN`) are never overwritten during re-scoring.

## Windows Setup & Run Commands

1. **Ensure PostgreSQL 18 is running** (port `5433` on this machine; `5432` is Odoo). Configure `backend/.env`.
2. **Migrations & base seed:**
   ```powershell
   cd backend
   npm run migrate
   npm run seed
   node m5/migrate.js
   ```
3. **Optional demo data (never runs automatically):**
   ```powershell
   # Attach demo M3/M4 records to existing real M1/M2 users & published jobs:
   node backend/m5/seed-demo.js

   # Or on a fresh DB, also create clearly marked @demo.talentai.local users/jobs:
   node backend/m5/seed-demo.js --with-users

   # Remove ONLY demo records:
   node backend/m5/seed-demo.js --clean
   ```
4. **Start all 3 services** (each in its own terminal):
   - **ML service (`:8000`):** `.\ml-service\.venv\Scripts\python.exe ml-service\app.py`
   - **Backend API + M5 worker (`:5000`):** `cd backend; npm start`
   - **Unified Frontend M1 + M2 + M5 (`:5173`):** `cd frontend; npm run dev`

## Running Tests

```powershell
# Python unit & HTTP tests
.\ml-service\.venv\Scripts\pytest.exe ml-service\test_scoring.py -v

# Backend M5 E2E tests (requires backend + ML service running + fresh --with-users demo seed)
node backend/m5/seed-demo.js --clean
node backend/m5/seed-demo.js --with-users
node backend/m5/e2e.test.mjs
```
