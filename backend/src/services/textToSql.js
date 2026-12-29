require("dotenv").config();
const pool = require("../config/database");

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const TIMEOUT_MS = 15000;

const ALLOWED_TABLES = new Set([
  "candidates",
  "candidate_skills",
  "skills",
  "education",
  "experience",
  "cvs",
  "cv_analyses",
]);

const FORBIDDEN_PATTERN =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|EXECUTE|CALL|DO|SET|INFORMATION_SCHEMA|USERS|AUTH_TOKENS|RECRUITERS|APPLICATIONS|APPLICATION_HISTORY|EVALUATIONS|JOBS|NOTIFICATIONS|PASSWORD_HASH)\b|\b(?:PG|M5)_[A-Z0-9_]*\b/i;
  
const SYSTEM_PROMPT = `You are a PostgreSQL expert for TalentAI.
Generate ONLY a read-only SQL query (SELECT or WITH ... SELECT) from the recruiter's request (the request may be written in English or French).

STRICTLY allowed schema (NO other table exists; never users, auth_tokens, recruiters, jobs, applications, evaluations, notifications, or m5_*):
- candidates (user_id BIGINT PK, location VARCHAR, headline VARCHAR, bio TEXT, linkedin VARCHAR, github VARCHAR, portfolio VARCHAR)
- skills (skill_id BIGINT PK, name VARCHAR, category VARCHAR)
- candidate_skills (candidate_id BIGINT FK->candidates.user_id, skill_id BIGINT FK->skills.skill_id, level VARCHAR, years NUMERIC)
- education (education_id BIGINT PK, candidate_id BIGINT FK->candidates.user_id, institution VARCHAR, degree VARCHAR, field VARCHAR, start_date DATE, end_date DATE, description TEXT)
- experience (experience_id BIGINT PK, candidate_id BIGINT FK->candidates.user_id, company VARCHAR, position VARCHAR, location VARCHAR, start_date DATE, end_date DATE, is_current BOOLEAN, description TEXT)
- cvs (cv_id BIGINT PK, candidate_id BIGINT FK->candidates.user_id, file_name VARCHAR, is_default BOOLEAN, uploaded_at TIMESTAMPTZ)
- cv_analyses (analysis_id BIGINT PK, cv_id BIGINT FK->cvs.cv_id, status VARCHAR, parsed_data JSONB, ats_score NUMERIC)

Strict rules:
1. Fix obvious typos (e.g., langchian -> '%langchain%') and split compound terms (e.g., groq llm -> '%groq%' and '%llm%').
2. Use ILIKE for text / skills / location searches.
3. When multiple skills or tools are requested, use OR to avoid zero results, compute COUNT(DISTINCT s.skill_id) FILTER (WHERE ...) AS matched_count, filter with HAVING COUNT(DISTINCT s.skill_id) FILTER (WHERE ...) >= 1, and sort with ORDER BY matched_count DESC before LIMIT 20.
4. Preserve all candidate skills via STRING_AGG(DISTINCT s.name, ', ') AS skills and also expose STRING_AGG(DISTINCT s.name, ', ') FILTER (WHERE ...) AS matched_skills. NEVER put a restrictive WHERE filter on s.name (use LEFT JOIN + HAVING COUNT(DISTINCT s.skill_id) FILTER (WHERE ...) >= 1).
5. If a job title or domain is mentioned (e.g., AI developer, full-stack), prioritize matching profiles in ORDER BY with CASE WHEN (c.headline ILIKE ... OR c.bio ILIKE ...) THEN 1 ELSE 0 END DESC (handle EN/FR variants, e.g., ai/ia).
6. If a minimum number of years of experience N is requested, NEVER use INNER JOIN experience or a blocking WHERE on experience or cs.years (often empty/NULL): keep all matching candidates and prioritize only in ORDER BY via CASE WHEN MAX(COALESCE(cs.years, 0)) >= N THEN 1 ELSE 0 END DESC.
7. Select clean columns for a candidate card: c.user_id, c.headline, c.location, LEFT(c.bio, 180) AS bio, skills (+ matched_skills and matched_count when relevant). Never select email, phone, password, or token.
8. No internal semicolons or SQL comments (-- or /*). Always end with LIMIT 20.
9. Respond ONLY in valid JSON: { "sql": "SELECT ...", "explanation": "Short, clear explanation in English" }`;

function createError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function extractCteNames(sql) {
  const ctes = new Set();
  const re = /\b(?:WITH(?:\s+RECURSIVE)?|,)\s*([a-z_][a-z0-9_]*)\s+AS\s*\(/gi;
  let match;
  while ((match = re.exec(sql)) !== null) ctes.add(match[1].toLowerCase());
  return ctes;
}

function validateSql(rawSql) {
  if (!rawSql || typeof rawSql !== "string") throw createError(422, "Empty SQL query.");
  let sql = rawSql.replace(/^```(?:sql)?\s*/i, "").replace(/\s*```$/i, "").trim();
  sql = sql.replace(/;\s*$/, "").trim();

  if (!sql) throw createError(422, "Empty SQL query.");
  if (sql.includes(";")) throw createError(400, "Multiple SQL statements are not allowed.");
  if (/--|\/\*|\*\//.test(sql)) throw createError(400, "SQL comments are not allowed.");
  if (!/^(SELECT|WITH)\b/i.test(sql)) throw createError(400, "Only SELECT/WITH queries are allowed.");
  if (FORBIDDEN_PATTERN.test(sql)) throw createError(400, "Query rejected: forbidden keyword or table.");

  const ctes = extractCteNames(sql);
  const sqlForScan = sql.replace(/\bEXTRACT\s*\(\s*[a-z_]+\s+FROM\b/gi, "EXTRACT(");
  const tableRefRe = /\b(?:FROM|JOIN)\s+(?!\()([a-z_][a-z0-9_.]*)/gi;
  let match;
  while ((match = tableRefRe.exec(sqlForScan)) !== null) {
    const ref = match[1].toLowerCase();
    if (ref.includes(".")) throw createError(400, `Schema reference not allowed: ${ref}`);
    if (!ALLOWED_TABLES.has(ref) && !ctes.has(ref)) {
      throw createError(400, `Table not allowed: ${ref}`);
    }
  }

  if (!/\bLIMIT\s+\d+\b/i.test(sql)) sql = `${sql} LIMIT 20`;
  return sql;
}

async function callGroq(messages) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw createError(503, "GROQ_API_KEY is missing in backend/.env");
  const model = process.env.GROQ_MODEL;
  if (!model) throw createError(503, "GROQ_MODEL is missing in backend/.env");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw createError(502, `Groq API error (${res.status}) ${body.slice(0, 120)}`);
    }
    const data = await res.json();
    const parsed = JSON.parse(data?.choices?.[0]?.message?.content || "{}");
    if (!parsed.sql) throw createError(422, "The LLM did not return a SQL query.");
    return { sql: parsed.sql, explanation: String(parsed.explanation || "Matching results found.") };
  } catch (err) {
    if (err.name === "AbortError") throw createError(504, "Groq API request timed out.");
    if (err.status) throw err;
    throw createError(502, `Invalid Groq response: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

async function executeReadOnly(sql) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    await client.query("SET LOCAL statement_timeout = '3000'");
    const result = await client.query(sql);
    await client.query("COMMIT");
    return result.rows;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => { });
    throw err;
  } finally {
    client.release();
  }
}

async function runRecruiterQuery(prompt) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: prompt },
  ];

  let generated = await callGroq(messages);
  let safeSql = validateSql(generated.sql);

  try {
    const rows = await executeReadOnly(safeSql);
    return { explanation: generated.explanation, sql: safeSql, count: rows.length, candidates: rows };
  } catch (sqlErr) {
    const retryMessages = [
      ...messages,
      { role: "assistant", content: JSON.stringify(generated) },
      {
        role: "user",
        content: `The SQL query failed with PostgreSQL error: "${sqlErr.message}". Fix the query while strictly respecting the allowed schema and rules, and return the explanation in English.`,
      },
    ];
    generated = await callGroq(retryMessages);
    safeSql = validateSql(generated.sql);
    try {
      const rows = await executeReadOnly(safeSql);
      return { explanation: generated.explanation, sql: safeSql, count: rows.length, candidates: rows };
    } catch (retryErr) {
      throw createError(422, `Could not execute generated query: ${retryErr.message}`);
    }
  }
}

module.exports = { validateSql, runRecruiterQuery };
