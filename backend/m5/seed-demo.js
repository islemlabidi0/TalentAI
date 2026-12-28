/**
 * TalentAI M5 — SEPARATE DEMO SEED SCRIPT (NEVER RUN AUTOMATICALLY)
 *
 * Purpose:
 *   Provides demo data ONLY for what is missing from previous team modules:
 *   M3 CV analysis records (cvs + cv_analyses.parsed_data) and M4 applications.
 *
 *   - By default, points demo CVs/applications to EXISTING real M1 users and M2 jobs.
 *   - With `--with-users`, creates clearly marked `@demo.talentai.local` M1 users,
 *     profiles, and M2 jobs using the real tables and bcrypt hashing (useful on a
 *     fresh dev database for demos and e2e.test.mjs).
 *   - Every inserted row ID is recorded in `m5_demo_records`.
 *
 * Commands:
 *   node backend/m5/seed-demo.js              # attach demo M3/M4 rows to existing real M1/M2 rows
 *   node backend/m5/seed-demo.js --with-users # also create demo M1/M2 users/jobs if missing
 *   node backend/m5/seed-demo.js --clean      # remove ONLY demo rows tracked in m5_demo_records
 */

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const bcrypt = require("bcryptjs");
const pool = require("../src/config/database");

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "DemoPass123!";
const ARGS = new Set(process.argv.slice(2));
const IS_CLEAN = ARGS.has("--clean") || ARGS.has("clean");
const WITH_USERS = ARGS.has("--with-users");

async function track(client, entityType, entityId) {
  await client.query(
    `INSERT INTO m5_demo_records (entity_type, entity_id)
     VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [entityType, entityId]
  );
}

async function getSkillMap(client) {
  const { rows } = await client.query("SELECT skill_id, LOWER(name) AS key, name FROM skills");
  return new Map(rows.map((r) => [r.key, r]));
}

async function cleanDemo() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const fetchIds = async (type) => {
      const { rows } = await client.query(
        "SELECT entity_id FROM m5_demo_records WHERE entity_type = $1",
        [type]
      );
      return rows.map((r) => r.entity_id);
    };

    const appIds = await fetchIds("application");
    const cvIds = await fetchIds("cv");
    const jobIds = await fetchIds("job");
    const userIds = await fetchIds("user");

    if (appIds.length) {
      await client.query("DELETE FROM m5_notification_events WHERE application_id = ANY($1::bigint[])", [appIds]);
      await client.query("DELETE FROM m5_matching_tasks WHERE application_id = ANY($1::bigint[])", [appIds]);
      await client.query("DELETE FROM m5_evaluation_meta WHERE application_id = ANY($1::bigint[])", [appIds]);
      await client.query("DELETE FROM evaluations WHERE application_id = ANY($1::bigint[])", [appIds]);
      await client.query("DELETE FROM application_history WHERE application_id = ANY($1::bigint[])", [appIds]);
      await client.query("DELETE FROM applications WHERE application_id = ANY($1::bigint[])", [appIds]);
    }
    if (cvIds.length) {
      await client.query("DELETE FROM cv_analyses WHERE cv_id = ANY($1::bigint[])", [cvIds]);
      await client.query("DELETE FROM cvs WHERE cv_id = ANY($1::bigint[])", [cvIds]);
    }
    if (jobIds.length) {
      await client.query("DELETE FROM m5_matching_tasks WHERE job_id = ANY($1::bigint[])", [jobIds]);
      await client.query("DELETE FROM m5_talent_pool WHERE source_job_id = ANY($1::bigint[])", [jobIds]);
      await client.query("DELETE FROM m5_job_skill_flags WHERE job_id = ANY($1::bigint[])", [jobIds]);
      await client.query("DELETE FROM m5_job_criteria WHERE job_id = ANY($1::bigint[])", [jobIds]);
      await client.query("DELETE FROM job_requirements WHERE job_id = ANY($1::bigint[])", [jobIds]);
      await client.query("DELETE FROM jobs WHERE job_id = ANY($1::bigint[])", [jobIds]);
    }
    if (userIds.length) {
      await client.query("DELETE FROM m5_talent_pool WHERE recruiter_id = ANY($1::bigint[]) OR candidate_id = ANY($1::bigint[])", [userIds]);
      await client.query("DELETE FROM notifications WHERE user_id = ANY($1::bigint[])", [userIds]);
      await client.query("DELETE FROM users WHERE user_id = ANY($1::bigint[])", [userIds]);
    }

    await client.query("DELETE FROM m5_demo_records");
    await client.query("COMMIT");
    console.log(
      `✓ Cleaned demo records only: ${appIds.length} application(s), ${cvIds.length} CV(s), ${jobIds.length} job(s), ${userIds.length} user(s).`
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function ensureDemoAccountsAndJobs(client, skillMap) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const upsertUser = async ({ fullName, email, role, companyName }) => {
    const existing = await client.query("SELECT user_id FROM users WHERE LOWER(email) = LOWER($1)", [email]);
    if (existing.rows[0]) return existing.rows[0].user_id;

    const { rows } = await client.query(
      `INSERT INTO users (full_name, email, password_hash, is_verified, role)
       VALUES ($1, $2, $3, TRUE, $4) RETURNING user_id`,
      [fullName, email, hash, role]
    );
    const userId = rows[0].user_id;
    await track(client, "user", userId);
    if (role === "CANDIDATE") {
      await client.query("INSERT INTO candidates (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [userId]);
    } else {
      await client.query(
        "INSERT INTO recruiters (user_id, company_name, position) VALUES ($1, $2, 'Lead Recruiter') ON CONFLICT DO NOTHING",
        [userId, companyName || "Demo Corp"]
      );
    }
    return userId;
  };

  const rec1Id = await upsertUser({
    fullName: "Nadia Mansour (Demo Recruiter)",
    email: "recruiter.demo@demo.talentai.local",
    role: "RECRUITER",
    companyName: "TalentAI Demo Labs",
  });
  const rec2Id = await upsertUser({
    fullName: "Karim Haddad (Demo Other Recruiter)",
    email: "recruiter2.demo@demo.talentai.local",
    role: "RECRUITER",
    companyName: "Other Corp Demo",
  });

  const demoCandidatesSpec = [
    {
      fullName: "Amina Ben Ali (Demo)",
      email: "amina.demo@demo.talentai.local",
      headline: "Senior Full-Stack Engineer — React, Node.js, PostgreSQL",
      location: "Tunis, Tunisia",
      bio: "Experienced full-stack developer building scalable React, Node.js, Express.js, PostgreSQL and Docker web applications with CI/CD.",
      skills: [
        { name: "React", level: "EXPERT", years: 4 },
        { name: "Node.js", level: "EXPERT", years: 4 },
        { name: "PostgreSQL", level: "ADVANCED", years: 3 },
        { name: "Docker", level: "INTERMEDIATE", years: 2 },
        { name: "TypeScript", level: "ADVANCED", years: 3 },
      ],
      experience: [
        { company: "FinTech Tunisia", position: "Senior Full-Stack Developer", startDate: "2022-01-01", endDate: null, isCurrent: true, description: "Built React, Node.js, PostgreSQL microservices with Docker and automated CI/CD pipelines." },
        { company: "WebAgency", position: "Frontend Developer", startDate: "2020-01-01", endDate: "2021-12-31", isCurrent: false, description: "Delivered responsive React and TypeScript applications." },
      ],
      education: [
        { institution: "INSAT", degree: "Engineering Degree in Computer Science", field: "Computer Science", startDate: "2017-09-01", endDate: "2020-06-30" },
      ],
      attachCv: true,
    },
    {
      fullName: "Youssef Khelifi (Demo)",
      email: "youssef.demo@demo.talentai.local",
      headline: "Junior Frontend Developer — React & JavaScript",
      location: "Sfax, Tunisia",
      bio: "Passionate developer focused on React and JavaScript interfaces, eager to grow in backend Node.js development.",
      skills: [
        { name: "React", level: "INTERMEDIATE", years: 1.5 },
        { name: "JavaScript", level: "INTERMEDIATE", years: 2 },
        { name: "HTML", level: "ADVANCED", years: 2 },
        { name: "CSS", level: "ADVANCED", years: 2 },
      ],
      experience: [
        { company: "StartupHub", position: "Junior Frontend Developer", startDate: "2024-06-01", endDate: null, isCurrent: true, description: "Built UI components in React, HTML and CSS." },
      ],
      education: [
        { institution: "FSM", degree: "Bachelor in Computer Science", field: "Software Engineering", startDate: "2021-09-01", endDate: "2024-06-30" },
      ],
      attachCv: true,
    },
    {
      fullName: "Salma Trabelsi (Demo - Profile Fallback)",
      email: "salma.demo@demo.talentai.local",
      headline: "Full-Stack Developer React / Node.js",
      location: "Sousse, Tunisia",
      bio: "No CV analysis attached — tests M5 profile fallback! Skilled in React, Node.js, PostgreSQL.",
      skills: [
        { name: "React", level: "ADVANCED", years: 3 },
        { name: "Node.js", level: "INTERMEDIATE", years: 2 },
        { name: "PostgreSQL", level: "INTERMEDIATE", years: 2 },
      ],
      experience: [
        { company: "CloudSoft", position: "Full-Stack Engineer", startDate: "2023-03-01", endDate: null, isCurrent: true, description: "Developed React frontends and Node.js REST APIs backed by PostgreSQL." },
      ],
      education: [
        { institution: "ENISo", degree: "Master in Software Engineering", field: "Software Engineering", startDate: "2020-09-01", endDate: "2022-06-30" },
      ],
      attachCv: false, // Intentionally no cv_analyses row to verify profile fallback
    },
    {
      fullName: "Mehdi Gharbi (Demo - Non-Applicant)",
      email: "mehdi.demo@demo.talentai.local",
      headline: "Marketing Specialist",
      location: "Ariana, Tunisia",
      bio: "Candidate who never applied to Recruiter 1 jobs (used to verify Talent Pool access control).",
      skills: [{ name: "Communication", level: "ADVANCED", years: 3 }],
      experience: [
        { company: "MediaLab", position: "Marketing Lead", startDate: "2022-01-01", endDate: null, isCurrent: true, description: "Brand campaigns and social media." },
      ],
      education: [
        { institution: "IHEC", degree: "Bachelor in Marketing", field: "Marketing", startDate: "2019-09-01", endDate: "2022-06-30" },
      ],
      attachCv: true,
    },
  ];

  const candidateIds = [];
  for (const spec of demoCandidatesSpec) {
    const cid = await upsertUser({ fullName: spec.fullName, email: spec.email, role: "CANDIDATE" });
    await client.query(
      `UPDATE candidates SET headline = $1, location = $2, bio = $3 WHERE user_id = $4`,
      [spec.headline, spec.location, spec.bio, cid]
    );

    // Sync M1 profile education/experience/skills (idempotent check)
    const { rows: existingEdu } = await client.query("SELECT 1 FROM education WHERE candidate_id = $1 LIMIT 1", [cid]);
    if (existingEdu.length === 0) {
      for (const e of spec.education) {
        await client.query(
          `INSERT INTO education (candidate_id, institution, degree, field, start_date, end_date)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [cid, e.institution, e.degree, e.field || null, e.startDate || null, e.endDate || null]
        );
      }
    }
    const { rows: existingExp } = await client.query("SELECT 1 FROM experience WHERE candidate_id = $1 LIMIT 1", [cid]);
    if (existingExp.length === 0) {
      for (const ex of spec.experience) {
        await client.query(
          `INSERT INTO experience (candidate_id, company, position, start_date, end_date, is_current, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [cid, ex.company, ex.position, ex.startDate, ex.endDate || null, Boolean(ex.isCurrent), ex.description || null]
        );
      }
    }
    for (const sk of spec.skills) {
      const s = skillMap.get(sk.name.toLowerCase());
      if (s) {
        await client.query(
          `INSERT INTO candidate_skills (candidate_id, skill_id, level, years)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (candidate_id, skill_id) DO NOTHING`,
          [cid, s.skill_id, sk.level, sk.years]
        );
      }
    }
    candidateIds.push({ id: cid, spec });
  }

  // Create demo job for Recruiter 1 if not already present
  let job1Id;
  const exJob1 = await client.query(
    "SELECT job_id FROM jobs WHERE recruiter_id = $1 AND title = $2 LIMIT 1",
    [rec1Id, "Full-Stack Developer (React / Node.js) [Demo]"]
  );
  if (exJob1.rows[0]) {
    job1Id = exJob1.rows[0].job_id;
  } else {
    const { rows } = await client.query(
      `INSERT INTO jobs (recruiter_id, title, description, location, contract_type, status, preselect_threshold, borderline_threshold)
       VALUES ($1, $2, $3, 'Tunis / Hybrid', 'CDI', 'PUBLISHED', 70, 50)
       RETURNING job_id`,
      [
        rec1Id,
        "Full-Stack Developer (React / Node.js) [Demo]",
        "Build modern web applications using React, Node.js, PostgreSQL and Docker with CI/CD pipelines.",
      ]
    );
    job1Id = rows[0].job_id;
    await track(client, "job", job1Id);
    const reqs = [
      { name: "React", type: "REQUIRED", min_level: "INTERMEDIATE", weight: 2 },
      { name: "Node.js", type: "REQUIRED", min_level: "INTERMEDIATE", weight: 2 },
      { name: "PostgreSQL", type: "REQUIRED", min_level: "BEGINNER", weight: 1.5 },
      { name: "Docker", type: "PREFERRED", min_level: "BEGINNER", weight: 1 },
    ];
    for (const r of reqs) {
      const s = skillMap.get(r.name.toLowerCase());
      if (s) {
        await client.query(
          `INSERT INTO job_requirements (job_id, skill_id, type, min_level, weight)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
          [job1Id, s.skill_id, r.type, r.min_level, r.weight]
        );
      }
    }
    await client.query(
      `INSERT INTO m5_job_criteria (job_id, min_years, experience_eliminatory, education_level, education_fields, education_eliminatory)
       VALUES ($1, 2, FALSE, 'Bachelor', '["Computer Science","Software Engineering"]'::jsonb, FALSE)
       ON CONFLICT DO NOTHING`,
      [job1Id]
    );
  }

  // Create demo job for Recruiter 2 (ownership isolation tests)
  let job2Id;
  const exJob2 = await client.query(
    "SELECT job_id FROM jobs WHERE recruiter_id = $1 AND title = $2 LIMIT 1",
    [rec2Id, "Data Analyst [Demo Other Recruiter]"]
  );
  if (exJob2.rows[0]) {
    job2Id = exJob2.rows[0].job_id;
  } else {
    const { rows } = await client.query(
      `INSERT INTO jobs (recruiter_id, title, description, location, contract_type, status, preselect_threshold, borderline_threshold)
       VALUES ($1, $2, $3, 'Remote', 'CDI', 'PUBLISHED', 70, 50)
       RETURNING job_id`,
      [rec2Id, "Data Analyst [Demo Other Recruiter]", "Analyze SQL and Python datasets for business reporting."]
    );
    job2Id = rows[0].job_id;
    await track(client, "job", job2Id);
  }

  return { rec1Id, rec2Id, job1Id, job2Id, candidateIds };
}

async function seedDemoCvAndApplication(client, candidateId, jobId, { parsedData, attachAnalysis = true, tag }) {
  // Reuse or create demo CV row (required by applications FK)
  const fileKey = `demo-cv-${tag}-${candidateId}.txt`;
  let cvId;
  const existingCv = await client.query("SELECT cv_id FROM cvs WHERE file_key = $1", [fileKey]);
  if (existingCv.rows[0]) {
    cvId = existingCv.rows[0].cv_id;
  } else {
    const { rows } = await client.query(
      `INSERT INTO cvs (candidate_id, file_name, file_key, is_default)
       VALUES ($1, $2, $3, FALSE)
       RETURNING cv_id`,
      [candidateId, `demo-${tag}.pdf`, fileKey]
    );
    cvId = rows[0].cv_id;
    await track(client, "cv", cvId);
  }

  if (attachAnalysis && parsedData) {
    await client.query(
      `INSERT INTO cv_analyses (cv_id, status, parsed_data)
       VALUES ($1, 'COMPLETED', $2)
       ON CONFLICT (cv_id) DO NOTHING`,
      [cvId, JSON.stringify(parsedData)]
    );
  }

  const existingApp = await client.query(
    "SELECT application_id FROM applications WHERE candidate_id = $1 AND job_id = $2",
    [candidateId, jobId]
  );
  if (existingApp.rows[0]) return existingApp.rows[0].application_id;

  const { rows } = await client.query(
    `INSERT INTO applications (candidate_id, job_id, cv_id, status, cover_note)
     VALUES ($1, $2, $3, 'SUBMITTED', $4)
     RETURNING application_id`,
    [candidateId, jobId, cvId, `Demo application (${tag}) for M5 matching verification.`]
  );
  const appId = rows[0].application_id;
  await track(client, "application", appId);
  return appId;
}

async function runSeed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const skillMap = await getSkillMap(client);

    if (WITH_USERS) {
      const ctx = await ensureDemoAccountsAndJobs(client, skillMap);
      let createdApps = 0;
      for (let i = 0; i < 3; i++) {
        const { id: cid, spec } = ctx.candidateIds[i];
        const parsedData = {
          name: spec.fullName,
          email: spec.email,
          location: spec.location,
          headline: spec.headline,
          bio: spec.bio,
          skills: spec.skills.map((s) => s.name), // Exact cv.js format!
          experience: spec.experience,
          education: spec.education,
        };
        await seedDemoCvAndApplication(client, cid, ctx.job1Id, {
          parsedData,
          attachAnalysis: spec.attachCv,
          tag: spec.attachCv ? `cv-${i + 1}` : `fallback-${i + 1}`,
        });
        createdApps++;
      }
      await client.query("COMMIT");
      console.log(`✓ Demo seed (--with-users) complete: ${createdApps} application(s) queued for automatic evaluation.`);
      console.log(`  Recruiter 1 login: recruiter.demo@demo.talentai.local / ${DEMO_PASSWORD}`);
      console.log(`  Recruiter 2 login: recruiter2.demo@demo.talentai.local / ${DEMO_PASSWORD}`);
      console.log(`  Candidate 1 login: amina.demo@demo.talentai.local / ${DEMO_PASSWORD}`);
      return;
    }

    // Default mode: strictly attach demo M3/M4 records to EXISTING real M1/M2 users & jobs
    const { rows: realJobs } = await client.query(
      "SELECT job_id, title FROM jobs WHERE status = 'PUBLISHED' ORDER BY job_id ASC LIMIT 1"
    );
    const { rows: realCandidates } = await client.query(
      `SELECT c.user_id, u.full_name, u.email, c.headline, c.location, c.bio
       FROM candidates c
       JOIN users u ON u.user_id = c.user_id
       WHERE u.email NOT LIKE '%@demo.talentai.local'
       ORDER BY c.user_id ASC
       LIMIT 5`
    );

    if (realJobs.length === 0 || realCandidates.length === 0) {
      await client.query("ROLLBACK");
      console.error(
        "✗ No existing real published jobs or real candidates found.\n" +
        "  Register a recruiter/candidate and publish a job in M1/M2 first,\n" +
        "  OR run: node backend/m5/seed-demo.js --with-users"
      );
      process.exitCode = 1;
      return;
    }

    const job = realJobs[0];
    for (const c of realCandidates) {
      const [sk, edu, exp] = await Promise.all([
        client.query("SELECT s.name FROM candidate_skills cs JOIN skills s ON s.skill_id = cs.skill_id WHERE cs.candidate_id = $1", [c.user_id]),
        client.query("SELECT institution, degree, field, start_date, end_date, description FROM education WHERE candidate_id = $1", [c.user_id]),
        client.query("SELECT company, position, start_date, end_date, is_current, description FROM experience WHERE candidate_id = $1", [c.user_id]),
      ]);
      const parsedData = {
        name: c.full_name,
        email: c.email,
        location: c.location,
        headline: c.headline,
        bio: c.bio,
        skills: sk.rows.map((r) => r.name),
        education: edu.rows.map((e) => ({
          degree: e.degree, institution: e.institution, field: e.field,
          startDate: e.start_date, endDate: e.end_date, description: e.description,
        })),
        experience: exp.rows.map((e) => ({
          position: e.position, company: e.company,
          startDate: e.start_date, endDate: e.end_date, isCurrent: e.is_current, description: e.description,
        })),
      };
      await seedDemoCvAndApplication(client, c.user_id, job.job_id, {
        parsedData,
        attachAnalysis: true,
        tag: `real-${c.user_id}`,
      });
    }
    await client.query("COMMIT");
    console.log(`✓ Attached ${realCandidates.length} demo application(s) & CV analyses to real job #${job.job_id} ("${job.title}").`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

(async () => {
  try {
    if (IS_CLEAN) {
      await cleanDemo();
    } else {
      await runSeed();
    }
  } catch (err) {
    console.error("✗ Demo seed error:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
