-- TalentAI M5: Matching & Notifications schema extension (idempotent)
-- Only creates M5-owned tables and triggers; does NOT alter teammates' table definitions.

BEGIN;

-- 1. Extra job criteria not present in M2's jobs / job_requirements tables
CREATE TABLE IF NOT EXISTS m5_job_criteria (
    job_id                 BIGINT       PRIMARY KEY REFERENCES jobs ON DELETE CASCADE,
    min_years              NUMERIC(4,1) CHECK (min_years IS NULL OR min_years >= 0),
    experience_eliminatory BOOLEAN      NOT NULL DEFAULT FALSE,
    education_level        VARCHAR(30),
    education_fields       JSONB        NOT NULL DEFAULT '[]'::jsonb,
    education_eliminatory  BOOLEAN      NOT NULL DEFAULT FALSE,
    updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Per-skill eliminatory flag (OFF by default; recruiter enables on M5 page)
CREATE TABLE IF NOT EXISTS m5_job_skill_flags (
    job_id         BIGINT  NOT NULL REFERENCES jobs ON DELETE CASCADE,
    skill_id       BIGINT  NOT NULL REFERENCES skills ON DELETE CASCADE,
    is_eliminatory BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (job_id, skill_id)
);

-- 2. Background matching task queue with retries (TS-006)
CREATE TABLE IF NOT EXISTS m5_matching_tasks (
    task_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_type      VARCHAR(30) NOT NULL CHECK (task_type IN ('EVALUATE_APPLICATION', 'RESCORE_JOB')),
    application_id BIGINT      REFERENCES applications ON DELETE CASCADE,
    job_id         BIGINT      REFERENCES jobs ON DELETE CASCADE,
    payload        JSONB       NOT NULL DEFAULT '{}'::jsonb,
    status         VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
    attempts       INTEGER     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts   INTEGER     NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
    next_run_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error     TEXT,
    locked_at      TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_m5_tasks_poll ON m5_matching_tasks (status, next_run_at);
CREATE INDEX IF NOT EXISTS idx_m5_tasks_app  ON m5_matching_tasks (application_id);
CREATE INDEX IF NOT EXISTS idx_m5_tasks_job  ON m5_matching_tasks (job_id);

-- 3. M5 evaluation metadata (eliminatory alerts, manual lock, data source, breakdown)
CREATE TABLE IF NOT EXISTS m5_evaluation_meta (
    application_id     BIGINT      PRIMARY KEY REFERENCES applications ON DELETE CASCADE,
    missed_eliminatory JSONB       NOT NULL DEFAULT '[]'::jsonb,
    eliminatory_alert  BOOLEAN     NOT NULL DEFAULT FALSE,
    breakdown          JSONB       NOT NULL DEFAULT '{}'::jsonb,
    data_source        VARCHAR(40) NOT NULL DEFAULT 'UNKNOWN',
    manual_decision    VARCHAR(20) CHECK (manual_decision IS NULL OR manual_decision IN ('PRESELECTED', 'BORDERLINE', 'REJECTED')),
    manual_locked      BOOLEAN     NOT NULL DEFAULT FALSE,
    scored_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Talent pool (US-1013)
CREATE TABLE IF NOT EXISTS m5_talent_pool (
    pool_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recruiter_id  BIGINT      NOT NULL REFERENCES recruiters ON DELETE CASCADE,
    candidate_id  BIGINT      NOT NULL REFERENCES candidates ON DELETE CASCADE,
    source_job_id BIGINT      REFERENCES jobs ON DELETE SET NULL,
    note          TEXT,
    added_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (recruiter_id, candidate_id)
);
CREATE INDEX IF NOT EXISTS idx_m5_pool_recruiter ON m5_talent_pool (recruiter_id);

-- 5. Notification preferences (US-1104)
CREATE TABLE IF NOT EXISTS m5_notification_preferences (
    user_id                 BIGINT      PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    in_app_enabled          BOOLEAN     NOT NULL DEFAULT TRUE,
    email_enabled           BOOLEAN     NOT NULL DEFAULT TRUE,
    events_new_application  BOOLEAN     NOT NULL DEFAULT TRUE,
    events_evaluation_ready BOOLEAN     NOT NULL DEFAULT TRUE,
    events_status_change    BOOLEAN     NOT NULL DEFAULT TRUE,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Optional notification metadata (event type, title, link) linked to team's notifications table
CREATE TABLE IF NOT EXISTS m5_notification_meta (
    notification_id BIGINT       PRIMARY KEY REFERENCES notifications ON DELETE CASCADE,
    event_type      VARCHAR(40)  NOT NULL,
    title           VARCHAR(160),
    link            VARCHAR(255),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Event outbox populated by DB trigger when applications.status changes (works even with external M4 writes)
CREATE TABLE IF NOT EXISTS m5_notification_events (
    event_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_type     VARCHAR(40) NOT NULL,
    application_id BIGINT      REFERENCES applications ON DELETE CASCADE,
    old_status     VARCHAR(20),
    new_status     VARCHAR(20),
    processed      BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_m5_events_pending ON m5_notification_events (processed, created_at);

-- 6. Demo record tracker (used ONLY by backend/m5/seed-demo.js for clean removal)
CREATE TABLE IF NOT EXISTS m5_demo_records (
    entity_type VARCHAR(40) NOT NULL,
    entity_id   BIGINT      NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (entity_type, entity_id)
);

-- 7. Automatic triggers (fire for both demo data and real future M2/M4 writes)
-- 7a. New application -> enqueue automatic evaluation task
CREATE OR REPLACE FUNCTION m5_enqueue_new_application() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO m5_matching_tasks (task_type, application_id, job_id, status, attempts, max_attempts)
    VALUES ('EVALUATE_APPLICATION', NEW.application_id, NEW.job_id, 'PENDING', 0, 3);

    INSERT INTO m5_notification_events (event_type, application_id, old_status, new_status)
    VALUES ('NEW_APPLICATION', NEW.application_id, NULL, NEW.status);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_m5_application_insert ON applications;
CREATE TRIGGER trg_m5_application_insert
AFTER INSERT ON applications
FOR EACH ROW EXECUTE PROCEDURE m5_enqueue_new_application();

-- 7b. Application status change -> emit status notification event for candidate
CREATE OR REPLACE FUNCTION m5_emit_status_change() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO m5_notification_events (event_type, application_id, old_status, new_status)
        VALUES ('STATUS_CHANGE', NEW.application_id, OLD.status, NEW.status);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_m5_application_status_notify ON applications;
CREATE TRIGGER trg_m5_application_status_notify
AFTER UPDATE OF status ON applications
FOR EACH ROW EXECUTE PROCEDURE m5_emit_status_change();

-- 7c. Job criteria_version incremented (M2 PUT or M5 criteria update) -> enqueue re-score task
CREATE OR REPLACE FUNCTION m5_enqueue_job_rescore() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.criteria_version IS DISTINCT FROM OLD.criteria_version THEN
        IF EXISTS (SELECT 1 FROM applications WHERE job_id = NEW.job_id) THEN
            INSERT INTO m5_matching_tasks (task_type, job_id, payload, status, attempts, max_attempts)
            VALUES (
                'RESCORE_JOB',
                NEW.job_id,
                jsonb_build_object('criteria_version', NEW.criteria_version),
                'PENDING',
                0,
                3
            );
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_m5_job_criteria_rescore ON jobs;
CREATE TRIGGER trg_m5_job_criteria_rescore
AFTER UPDATE OF criteria_version ON jobs
FOR EACH ROW EXECUTE PROCEDURE m5_enqueue_job_rescore();

COMMIT;
