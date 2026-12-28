/**
 * TalentAI M5 — Single integration adapter for M3 (CV analyses) and M4 (applications).
 *
 * Switching from demo data to real M3/M4 implementations ONLY requires adjusting
 * this file (if column shapes change) — scoring, routes, worker, and pages stay untouched.
 *
 * Priority order for candidate data:
 *   1. Real/stored cv_analyses.parsed_data (status = 'COMPLETED') for the application's CV
 *      (exact format produced by backend/src/routes/cv.js).
 *   2. Fallback to real M1 profile tables (candidates, candidate_skills, education, experience)
 *      when no CV analysis exists OR for any section missing from parsed_data.
 *
 * Fairness guarantee: personal fields (name, age, gender, photo, nationality, address,
 * contact details, social links) are stripped before data ever leaves this adapter.
 */

const EXCLUDED_KEYS = new Set([
  "name", "full_name", "fullname", "first_name", "firstname", "last_name", "lastname",
  "age", "birth_date", "birthdate", "date_of_birth", "dob",
  "gender", "sex", "photo", "avatar", "picture", "image",
  "nationality", "citizenship",
  "address", "street", "postal_code", "zip", "city", "country", "location",
  "phone", "mobile", "telephone", "email", "mail",
  "linkedin", "github", "portfolio", "website",
  "marital_status", "religion", "disability", "ethnicity",
]);

function stripPersonal(obj, parentKey = "") {
  if (!obj || typeof obj !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const lk = k.toLowerCase();
    // Preserve skill "name" inside the skills array (it is a technology, not a person's name)
    if (EXCLUDED_KEYS.has(lk) && !(parentKey === "skills" && lk === "name")) continue;
    if (Array.isArray(v)) {
      out[k] = v.map((item) => (item && typeof item === "object" ? stripPersonal(item, lk) : item));
    } else if (v && typeof v === "object") {
      out[k] = stripPersonal(v, lk);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function normalizeParsedEducation(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((e) => e && typeof e === "object")
    .map((e) => ({
      degree: e.degree || "",
      institution: e.institution || "",
      field: e.field || "",
      startDate: e.startDate || e.start_date || null,
      endDate: e.endDate || e.end_date || null,
      description: e.description || "",
    }));
}

function normalizeParsedExperience(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((e) => e && typeof e === "object")
    .map((e) => ({
      position: e.position || e.title || "",
      company: e.company || "",
      startDate: e.startDate || e.start_date || null,
      endDate: e.endDate || e.end_date || null,
      isCurrent: Boolean(e.isCurrent ?? e.is_current),
      description: e.description || "",
    }));
}

function normalizeParsedSkills(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((s) => {
      if (typeof s === "string") return { name: s.trim(), level: null, years: null };
      if (s && typeof s === "object") {
        const name = String(s.name || s.skill_name || "").trim();
        return name ? { name, level: s.level || null, years: s.years ?? null } : null;
      }
      return null;
    })
    .filter(Boolean);
}

/**
 * Load candidate scoring payload:
 *   1. cv_analyses.parsed_data for cvId (or candidate's default/latest completed analysis)
 *   2. Fallback / merge missing sections from M1 profile tables
 */
async function getCandidateData(db, candidateId, cvId = null) {
  // 1. Try M3 cv_analyses.parsed_data first
  let analysisRow = null;
  if (cvId) {
    const { rows } = await db.query(
      `SELECT ca.analysis_id, ca.cv_id, ca.status, ca.parsed_data, ca.ats_score
       FROM cv_analyses ca
       JOIN cvs c ON c.cv_id = ca.cv_id
       WHERE ca.cv_id = $1 AND c.candidate_id = $2 AND ca.status = 'COMPLETED'
       LIMIT 1`,
      [cvId, candidateId]
    );
    analysisRow = rows[0] || null;
  }
  if (!analysisRow) {
    const { rows } = await db.query(
      `SELECT ca.analysis_id, ca.cv_id, ca.status, ca.parsed_data, ca.ats_score
       FROM cv_analyses ca
       JOIN cvs c ON c.cv_id = ca.cv_id
       WHERE c.candidate_id = $1 AND ca.status = 'COMPLETED'
       ORDER BY c.is_default DESC, c.uploaded_at DESC
       LIMIT 1`,
      [candidateId]
    );
    analysisRow = rows[0] || null;
  }

  // 2. Always load M1 profile data as fallback
  const [candRes, skillRes, eduRes, expRes] = await Promise.all([
    db.query("SELECT user_id, headline, bio FROM candidates WHERE user_id = $1", [candidateId]),
    db.query(
      `SELECT s.name, cs.level, cs.years
       FROM candidate_skills cs
       JOIN skills s ON s.skill_id = cs.skill_id
       WHERE cs.candidate_id = $1`,
      [candidateId]
    ),
    db.query(
      `SELECT institution, degree, field, start_date, end_date, description
       FROM education
       WHERE candidate_id = $1
       ORDER BY start_date DESC NULLS LAST`,
      [candidateId]
    ),
    db.query(
      `SELECT company, position, start_date, end_date, is_current, description
       FROM experience
       WHERE candidate_id = $1
       ORDER BY start_date DESC NULLS LAST`,
      [candidateId]
    ),
  ]);

  const profile = candRes.rows[0] || {};
  const profileSkills = skillRes.rows.map((r) => ({
    name: r.name,
    level: r.level || null,
    years: r.years !== null ? Number(r.years) : null,
  }));
  const profileEdu = normalizeParsedEducation(eduRes.rows);
  const profileExp = normalizeParsedExperience(expRes.rows);

  const parsed = analysisRow?.parsed_data && typeof analysisRow.parsed_data === "object"
    ? analysisRow.parsed_data
    : null;

  if (!parsed) {
    return {
      dataSource: "PROFILE_FALLBACK",
      analysisId: null,
      payload: stripPersonal({
        headline: profile.headline || "",
        bio: profile.bio || "",
        skills: profileSkills,
        education: profileEdu,
        experience: profileExp,
      }),
    };
  }

  const parsedSkills = normalizeParsedSkills(parsed.skills);
  const parsedEdu = normalizeParsedEducation(parsed.education);
  const parsedExp = normalizeParsedExperience(parsed.experience);

  let usedFallback = false;
  let finalSkills = parsedSkills;
  if (parsedSkills.length === 0 && profileSkills.length > 0) {
    finalSkills = profileSkills;
    usedFallback = true;
  } else if (parsedSkills.length > 0 && profileSkills.length > 0) {
    // Enrich level info from M1 profile without overriding CV skills
    const profileLevelByName = new Map(profileSkills.map((s) => [s.name.toLowerCase(), s]));
    finalSkills = parsedSkills.map((s) => {
      const p = profileLevelByName.get(s.name.toLowerCase());
      if (p && !s.level && p.level) return { ...s, level: p.level, years: s.years ?? p.years };
      return s;
    });
  }

  const finalEdu = parsedEdu.length > 0 ? parsedEdu : (profileEdu.length > 0 ? (usedFallback = true, profileEdu) : []);
  const finalExp = parsedExp.length > 0 ? parsedExp : (profileExp.length > 0 ? (usedFallback = true, profileExp) : []);
  const headline = parsed.headline || (profile.headline ? (usedFallback = true, profile.headline) : "");
  const bio = parsed.bio || (profile.bio ? (usedFallback = true, profile.bio) : "");

  return {
    dataSource: usedFallback ? "CV_ANALYSIS+PROFILE_FALLBACK" : "CV_ANALYSIS",
    analysisId: analysisRow.analysis_id,
    payload: stripPersonal({
      headline,
      bio,
      skills: finalSkills,
      education: finalEdu,
      experience: finalExp,
      total_experience_years: parsed.total_experience_years ?? parsed.totalExperienceYears ?? null,
    }),
  };
}

/**
 * Load job requirements (M2) merged with M5 extra criteria (min_years, education, eliminatory flags).
 */
async function getJobCriteriaForScoring(db, jobId) {
  const { rows: jobRows } = await db.query(
    `SELECT j.job_id, j.recruiter_id, j.title, j.description, j.status,
            j.criteria_version, j.preselect_threshold, j.borderline_threshold,
            c.min_years, c.experience_eliminatory, c.education_level,
            c.education_fields, c.education_eliminatory
     FROM jobs j
     LEFT JOIN m5_job_criteria c ON c.job_id = j.job_id
     WHERE j.job_id = $1`,
    [jobId]
  );
  const job = jobRows[0];
  if (!job) return null;

  const { rows: reqRows } = await db.query(
    `SELECT jr.requirement_id, jr.skill_id, s.name AS skill_name, s.category AS skill_category,
            jr.type, jr.min_level, jr.weight,
            COALESCE(f.is_eliminatory, FALSE) AS is_eliminatory
     FROM job_requirements jr
     JOIN skills s ON s.skill_id = jr.skill_id
     LEFT JOIN m5_job_skill_flags f ON f.job_id = jr.job_id AND f.skill_id = jr.skill_id
     WHERE jr.job_id = $1
     ORDER BY jr.requirement_id ASC`,
    [jobId]
  );

  return {
    job_id: job.job_id,
    recruiter_id: job.recruiter_id,
    title: job.title,
    description: job.description,
    status: job.status,
    criteria_version: Number(job.criteria_version),
    preselect_threshold: Number(job.preselect_threshold ?? 70),
    borderline_threshold: Number(job.borderline_threshold ?? 50),
    min_years: job.min_years !== null && job.min_years !== undefined ? Number(job.min_years) : null,
    experience_eliminatory: Boolean(job.experience_eliminatory),
    education_level: job.education_level || null,
    education_fields: Array.isArray(job.education_fields) ? job.education_fields : [],
    education_eliminatory: Boolean(job.education_eliminatory),
    requirements: reqRows.map((r) => ({
      requirement_id: r.requirement_id,
      skill_id: Number(r.skill_id),
      name: r.skill_name,
      skill_name: r.skill_name,
      skill_category: r.skill_category,
      type: r.type,
      min_level: r.min_level || null,
      weight: Number(r.weight ?? 1),
      is_eliminatory: Boolean(r.is_eliminatory),
    })),
  };
}

/**
 * Load a single M4 application joined with candidate (M1) and job (M2) metadata.
 */
async function getApplicationForScoring(db, applicationId) {
  const { rows } = await db.query(
    `SELECT a.application_id, a.candidate_id, a.job_id, a.cv_id, a.status,
            a.cover_note, a.recruiter_note, a.applied_at,
            j.recruiter_id, j.title AS job_title, j.criteria_version,
            u.full_name AS candidate_name, u.email AS candidate_email,
            r_u.email AS recruiter_email, r_u.full_name AS recruiter_name
     FROM applications a
     JOIN jobs j ON j.job_id = a.job_id
     JOIN users u ON u.user_id = a.candidate_id
     JOIN users r_u ON r_u.user_id = j.recruiter_id
     WHERE a.application_id = $1`,
    [applicationId]
  );
  return rows[0] || null;
}

/**
 * List all M4 applications for a given job.
 */
async function getJobApplications(db, jobId) {
  const { rows } = await db.query(
    `SELECT application_id, candidate_id, job_id, cv_id, status, applied_at
     FROM applications
     WHERE job_id = $1
     ORDER BY application_id ASC`,
    [jobId]
  );
  return rows;
}

/**
 * Read M4 application status history timeline.
 */
async function getApplicationHistory(db, applicationId) {
  const { rows } = await db.query(
    `SELECT history_id, application_id, status, changed_at
     FROM application_history
     WHERE application_id = $1
     ORDER BY changed_at ASC, history_id ASC`,
    [applicationId]
  );
  return rows;
}

/**
 * Verify whether a candidate has ever applied to any job owned by recruiterId.
 * Used by Talent Pool authorization (US-1013).
 */
async function hasCandidateAppliedToRecruiter(db, recruiterId, candidateId) {
  const { rows } = await db.query(
    `SELECT a.job_id
     FROM applications a
     JOIN jobs j ON j.job_id = a.job_id
     WHERE j.recruiter_id = $1 AND a.candidate_id = $2
     ORDER BY a.applied_at DESC
     LIMIT 1`,
    [recruiterId, candidateId]
  );
  return rows[0] ? rows[0].job_id : null;
}

/**
 * Update an application's status (used by recruiter manual decision review).
 * DB trigger trg_m5_application_status_notify will emit the candidate notification event.
 */
async function updateApplicationStatus(db, applicationId, status, recruiterNote) {
  const sets = ["status = $1"];
  const params = [status];
  if (recruiterNote !== undefined) {
    params.push(recruiterNote);
    sets.push(`recruiter_note = $${params.length}`);
  }
  params.push(applicationId);
  const { rows } = await db.query(
    `UPDATE applications SET ${sets.join(", ")} WHERE application_id = $${params.length} RETURNING *`,
    params
  );
  return rows[0] || null;
}

module.exports = {
  EXCLUDED_KEYS,
  stripPersonal,
  getCandidateData,
  getJobCriteriaForScoring,
  getApplicationForScoring,
  getJobApplications,
  getApplicationHistory,
  hasCandidateAppliedToRecruiter,
  updateApplicationStatus,
};
