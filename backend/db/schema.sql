-- TalentAI : full PostgreSQL schema (PostgreSQL 12+)
-- Works on an empty database and on the existing one (safe to run again).
-- pgAdmin: open in the Query Tool and press F5.

BEGIN;

-- 1. Users (User is abstract; Candidate and Recruiter inherit from it)
CREATE TABLE IF NOT EXISTS users (
    user_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name     VARCHAR(150) NOT NULL,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_verified   BOOLEAN      NOT NULL DEFAULT FALSE,
    role          VARCHAR(10)  NOT NULL CHECK (role IN ('CANDIDATE', 'RECRUITER')),
    UNIQUE (user_id, role)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users (LOWER(email));

CREATE TABLE IF NOT EXISTS candidates (
    user_id  BIGINT PRIMARY KEY,
    role     VARCHAR(10) NOT NULL DEFAULT 'CANDIDATE' CHECK (role = 'CANDIDATE'),
    phone    VARCHAR(30),
    location VARCHAR(150),
    headline VARCHAR(200),
    bio      TEXT,
    linkedin VARCHAR(255),
    github   VARCHAR(255),
    portfolio VARCHAR(255),
    FOREIGN KEY (user_id, role) REFERENCES users (user_id, role) ON DELETE CASCADE
);

-- Columns added later (needed if the table already existed)
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS bio       TEXT;
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS linkedin  VARCHAR(255);
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS github    VARCHAR(255);
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS portfolio VARCHAR(255);

-- Candidate's education history
CREATE TABLE IF NOT EXISTS education (
    education_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    candidate_id BIGINT       NOT NULL REFERENCES candidates ON DELETE CASCADE,
    institution  VARCHAR(200) NOT NULL,
    degree       VARCHAR(150) NOT NULL,
    field        VARCHAR(150),
    start_date   DATE,
    end_date     DATE,
    description  TEXT
);

-- Candidate's work experience
CREATE TABLE IF NOT EXISTS experience (
    experience_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    candidate_id  BIGINT       NOT NULL REFERENCES candidates ON DELETE CASCADE,
    company       VARCHAR(200) NOT NULL,
    position      VARCHAR(150) NOT NULL,
    location      VARCHAR(150),
    start_date    DATE         NOT NULL,
    end_date      DATE,
    is_current    BOOLEAN      NOT NULL DEFAULT FALSE,
    description   TEXT
);

CREATE TABLE IF NOT EXISTS skills (
    skill_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     VARCHAR(100) NOT NULL,
    category VARCHAR(100)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_skills_name ON skills (LOWER(name));

-- Candidate's skills (links to global skills table)
CREATE TABLE IF NOT EXISTS candidate_skills (
    candidate_id BIGINT      NOT NULL REFERENCES candidates ON DELETE CASCADE,
    skill_id     BIGINT      NOT NULL REFERENCES skills,
    level        VARCHAR(30),  -- e.g., 'Beginner', 'Intermediate', 'Expert'
    years        NUMERIC(4,1),
    PRIMARY KEY (candidate_id, skill_id)
);

CREATE TABLE IF NOT EXISTS recruiters (
    user_id      BIGINT PRIMARY KEY,
    role         VARCHAR(10)  NOT NULL DEFAULT 'RECRUITER' CHECK (role = 'RECRUITER'),
    company_name VARCHAR(150) NOT NULL,
    position     VARCHAR(100),
    website      VARCHAR(255),
    FOREIGN KEY (user_id, role) REFERENCES users (user_id, role) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    notification_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT      NOT NULL REFERENCES users ON DELETE CASCADE,
    message         TEXT        NOT NULL,
    is_read         BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Authentication tokens (for email verification, password reset, refresh tokens)
CREATE TABLE IF NOT EXISTS auth_tokens (
    token_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users ON DELETE CASCADE,
    type       VARCHAR(20)  NOT NULL CHECK (type IN ('VERIFY', 'RESET', 'REFRESH')),
    token_hash VARCHAR(64)  NOT NULL UNIQUE,  -- SHA-256 hex
    expires_at TIMESTAMPTZ  NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tokens_user ON auth_tokens (user_id);
ALTER TABLE auth_tokens ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 2. Jobs and required skills
CREATE TABLE IF NOT EXISTS jobs (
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

CREATE TABLE IF NOT EXISTS job_requirements (
    requirement_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id         BIGINT       NOT NULL REFERENCES jobs ON DELETE CASCADE,
    skill_id       BIGINT       NOT NULL REFERENCES skills,
    type           VARCHAR(20)  NOT NULL CHECK (type IN ('REQUIRED', 'PREFERRED')),
    min_level      VARCHAR(30),
    weight         NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (weight >= 0),
    UNIQUE (job_id, skill_id)
);

-- 3. CVs and their analysis
CREATE TABLE IF NOT EXISTS cvs (
    cv_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    candidate_id BIGINT       NOT NULL REFERENCES candidates ON DELETE CASCADE,
    file_name    VARCHAR(255) NOT NULL,
    file_key     VARCHAR(500) NOT NULL UNIQUE,
    is_default   BOOLEAN      NOT NULL DEFAULT FALSE,
    uploaded_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (cv_id, candidate_id)
);
-- at most one default CV per candidate
CREATE UNIQUE INDEX IF NOT EXISTS uq_cvs_default ON cvs (candidate_id) WHERE is_default;

CREATE TABLE IF NOT EXISTS cv_analyses (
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
CREATE TABLE IF NOT EXISTS applications (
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

CREATE TABLE IF NOT EXISTS evaluations (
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

CREATE TABLE IF NOT EXISTS application_history (
    history_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id BIGINT      NOT NULL REFERENCES applications ON DELETE CASCADE,
    status         VARCHAR(20) NOT NULL,
    changed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Record every status change automatically
CREATE OR REPLACE FUNCTION log_application_status() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO application_history (application_id, status)
        VALUES (NEW.application_id, NEW.status);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_application_status ON applications;
CREATE TRIGGER trg_application_status
AFTER INSERT OR UPDATE OF status ON applications
FOR EACH ROW EXECUTE PROCEDURE log_application_status();

-- 5. Indexes on foreign keys not already covered
CREATE INDEX IF NOT EXISTS idx_notifications_user   ON notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_education_candidate  ON education (candidate_id);
CREATE INDEX IF NOT EXISTS idx_experience_candidate ON experience (candidate_id);
CREATE INDEX IF NOT EXISTS idx_candidate_skills_skill ON candidate_skills (skill_id);
CREATE INDEX IF NOT EXISTS idx_jobs_recruiter       ON jobs (recruiter_id);
CREATE INDEX IF NOT EXISTS idx_requirements_skill   ON job_requirements (skill_id);
CREATE INDEX IF NOT EXISTS idx_cvs_candidate        ON cvs (candidate_id);
CREATE INDEX IF NOT EXISTS idx_applications_job     ON applications (job_id);
CREATE INDEX IF NOT EXISTS idx_applications_cv      ON applications (cv_id);
CREATE INDEX IF NOT EXISTS idx_history_app          ON application_history (application_id);

COMMIT;