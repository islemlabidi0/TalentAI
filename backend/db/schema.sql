-- TalentAI : PostgreSQL schema (PostgreSQL 12+)
-- Run inside an empty database:
--   psql -U postgres -d talentai -v ON_ERROR_STOP=1 -f talentai_schema.sql

BEGIN;

-- 1. Users (User is abstract; Candidate and Recruiter inherit from it)
CREATE TABLE users (
    user_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name     VARCHAR(150) NOT NULL,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_verified   BOOLEAN      NOT NULL DEFAULT FALSE,
    role          VARCHAR(10)  NOT NULL CHECK (role IN ('CANDIDATE', 'RECRUITER')),
    UNIQUE (user_id, role)
);
CREATE UNIQUE INDEX uq_users_email ON users (LOWER(email));

CREATE TABLE candidates (
    user_id  BIGINT PRIMARY KEY,
    role     VARCHAR(10) NOT NULL DEFAULT 'CANDIDATE' CHECK (role = 'CANDIDATE'),
    phone    VARCHAR(30),
    location VARCHAR(150),
    headline VARCHAR(200),
    FOREIGN KEY (user_id, role) REFERENCES users (user_id, role) ON DELETE CASCADE
);

CREATE TABLE recruiters (
    user_id      BIGINT PRIMARY KEY,
    role         VARCHAR(10)  NOT NULL DEFAULT 'RECRUITER' CHECK (role = 'RECRUITER'),
    company_name VARCHAR(150) NOT NULL,
    position     VARCHAR(100),
    website      VARCHAR(255),
    FOREIGN KEY (user_id, role) REFERENCES users (user_id, role) ON DELETE CASCADE
);

CREATE TABLE notifications (
    notification_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT      NOT NULL REFERENCES users ON DELETE CASCADE,
    message         TEXT        NOT NULL,
    is_read         BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Jobs and required skills
CREATE TABLE jobs (
    job_id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recruiter_id         BIGINT       NOT NULL REFERENCES recruiters,
    title                VARCHAR(200) NOT NULL,
    description          TEXT         NOT NULL,
    location             VARCHAR(150),
    contract_type        VARCHAR(30),
    deadline             DATE,
    status               VARCHAR(20)  NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT', 'PUBLISHED', 'CLOSED')),
    criteria_version     INTEGER      NOT NULL DEFAULT 1 CHECK (criteria_version > 0),
    preselect_threshold  NUMERIC(5,2) NOT NULL DEFAULT 70 CHECK (preselect_threshold BETWEEN 0 AND 100),
    borderline_threshold NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (borderline_threshold BETWEEN 0 AND 100),
    CHECK (borderline_threshold <= preselect_threshold)
);

CREATE TABLE skills (
    skill_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     VARCHAR(100) NOT NULL,
    category VARCHAR(100)
);
CREATE UNIQUE INDEX uq_skills_name ON skills (LOWER(name));

CREATE TABLE job_requirements (
    requirement_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id         BIGINT       NOT NULL REFERENCES jobs ON DELETE CASCADE,
    skill_id       BIGINT       NOT NULL REFERENCES skills,
    type           VARCHAR(20)  NOT NULL CHECK (type IN ('REQUIRED', 'PREFERRED')),
    min_level      VARCHAR(30),
    weight         NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (weight >= 0),
    UNIQUE (job_id, skill_id)
);

-- 3. CVs and their analysis
CREATE TABLE cvs (
    cv_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    candidate_id BIGINT       NOT NULL REFERENCES candidates ON DELETE CASCADE,
    file_name    VARCHAR(255) NOT NULL,
    file_key     VARCHAR(500) NOT NULL UNIQUE,
    is_default   BOOLEAN      NOT NULL DEFAULT FALSE,
    uploaded_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (cv_id, candidate_id)
);
-- at most one default CV per candidate
CREATE UNIQUE INDEX uq_cvs_default ON cvs (candidate_id) WHERE is_default;

CREATE TABLE cv_analyses (
    analysis_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cv_id           BIGINT      NOT NULL UNIQUE REFERENCES cvs ON DELETE CASCADE,  -- 0..1
    status          VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
    parsed_data     JSONB,
    ats_score       NUMERIC(5,2) CHECK (ats_score BETWEEN 0 AND 100),
    issues          JSONB,
    recommendations JSONB
);

-- 4. Applications, evaluations, history
CREATE TABLE applications (
    application_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    candidate_id   BIGINT      NOT NULL REFERENCES candidates ON DELETE CASCADE,
    job_id         BIGINT      NOT NULL REFERENCES jobs,
    cv_id          BIGINT      NOT NULL,
    status         VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED'
                   CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'PRESELECTED',
                                     'ACCEPTED', 'REJECTED', 'WITHDRAWN')),
    cover_note     TEXT,
    recruiter_note TEXT,
    applied_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (candidate_id, job_id),
    -- the CV used must belong to the candidate who applies
    FOREIGN KEY (cv_id, candidate_id) REFERENCES cvs (cv_id, candidate_id)
);

CREATE TABLE evaluations (
    evaluation_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id      BIGINT       NOT NULL UNIQUE REFERENCES applications ON DELETE CASCADE,  -- 0..1
    compatibility_score NUMERIC(5,2) CHECK (compatibility_score BETWEEN 0 AND 100),
    skills_score        NUMERIC(5,2) CHECK (skills_score BETWEEN 0 AND 100),
    experience_score    NUMERIC(5,2) CHECK (experience_score BETWEEN 0 AND 100),
    education_score     NUMERIC(5,2) CHECK (education_score BETWEEN 0 AND 100),
    semantic_score      NUMERIC(5,2) CHECK (semantic_score BETWEEN 0 AND 100),
    matched_skills      JSONB        NOT NULL DEFAULT '[]',
    missing_skills      JSONB        NOT NULL DEFAULT '[]',
    explanation         TEXT,
    decision            VARCHAR(20)  CHECK (decision IN ('PRESELECTED', 'BORDERLINE', 'REJECTED')),
    override_reason     TEXT,
    criteria_version    INTEGER      NOT NULL CHECK (criteria_version > 0)
);

CREATE TABLE application_history (
    history_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id BIGINT      NOT NULL REFERENCES applications ON DELETE CASCADE,
    status         VARCHAR(20) NOT NULL,
    changed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Record every status change automatically
CREATE FUNCTION log_application_status() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO application_history (application_id, status)
        VALUES (NEW.application_id, NEW.status);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_application_status
AFTER INSERT OR UPDATE OF status ON applications
FOR EACH ROW EXECUTE PROCEDURE log_application_status();

-- 5. Indexes on foreign keys not already covered
CREATE INDEX idx_notifications_user ON notifications (user_id);
CREATE INDEX idx_jobs_recruiter     ON jobs (recruiter_id);
CREATE INDEX idx_requirements_skill ON job_requirements (skill_id);
CREATE INDEX idx_cvs_candidate      ON cvs (candidate_id);
CREATE INDEX idx_applications_job   ON applications (job_id);
CREATE INDEX idx_applications_cv    ON applications (cv_id);
CREATE INDEX idx_history_app        ON application_history (application_id);

COMMIT;
