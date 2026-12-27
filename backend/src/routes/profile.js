const router = require("express").Router();
const { z } = require("zod");
const pool = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth");

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// Validation schemas
const candidateProfileSchema = z.object({
  phone: z.string().max(30).nullish(),
  location: z.string().max(150).nullish(),
  headline: z.string().max(200).nullish(),
  bio: z.string().nullish(),
  linkedin: z.union([z.string().url("Please enter a valid LinkedIn URL"), z.literal("")]).nullish(),
  github: z.union([z.string().url("Please enter a valid GitHub URL"), z.literal("")]).nullish(),
  portfolio: z.union([z.string().url("Please enter a valid Portfolio URL"), z.literal("")]).nullish(),
});

const recruiterProfileSchema = z.object({
  companyName: z.string().trim().min(1, "Company name is required").max(150),
  position: z.string().max(100).or(z.literal("")),
  website: z.union([z.string().url("Please enter a valid website URL"), z.literal("")]),
}).partial().refine(
  (data) => !data.companyName || data.companyName.trim().length > 0,
  { message: "Company name cannot be empty", path: ["companyName"] }
);

// Get current user's profile
router.get("/", requireAuth, handle(async (req, res) => {
  const userId = req.user.id;
  const role = req.user.role;

  if (role === "CANDIDATE") {
    const { rows } = await pool.query(
      "SELECT * FROM candidates WHERE user_id = $1",
      [userId]
    );
    if (!rows[0]) return res.status(404).json({ error: "Profile not found" });
    res.json(rows[0]);
  } else {
    const { rows } = await pool.query(
      "SELECT * FROM recruiters WHERE user_id = $1",
      [userId]
    );
    if (!rows[0]) return res.status(404).json({ error: "Profile not found" });
    res.json(rows[0]);
  }
}));

// Update profile
router.put("/", requireAuth, handle(async (req, res) => {
  const userId = req.user.id;
  const role = req.user.role;

  if (role === "CANDIDATE") {
    const parsed = candidateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      console.error("Candidate profile validation error:", parsed.error.issues);
      return res.status(400).json({ 
        error: "Invalid profile data", 
        details: parsed.error.issues 
      });
    }

    const { phone, location, headline, bio, linkedin, github, portfolio } = parsed.data;
    
    // Build dynamic update query based on provided fields
    const updates = [];
    const values = [];
    let paramCount = 1;
    
    if (phone !== undefined) {
      updates.push(`phone = $${paramCount++}`);
      values.push(phone || null);
    }
    if (location !== undefined) {
      updates.push(`location = $${paramCount++}`);
      values.push(location || null);
    }
    if (headline !== undefined) {
      updates.push(`headline = $${paramCount++}`);
      values.push(headline || null);
    }
    if (bio !== undefined) {
      updates.push(`bio = $${paramCount++}`);
      values.push(bio || null);
    }
    if (linkedin !== undefined) {
      updates.push(`linkedin = $${paramCount++}`);
      values.push(linkedin || null);
    }
    if (github !== undefined) {
      updates.push(`github = $${paramCount++}`);
      values.push(github || null);
    }
    if (portfolio !== undefined) {
      updates.push(`portfolio = $${paramCount++}`);
      values.push(portfolio || null);
    }
    
    if (updates.length === 0) {
      // No updates provided, just return current profile
      const { rows } = await pool.query(
        "SELECT * FROM candidates WHERE user_id = $1",
        [userId]
      );
      return res.json(rows[0]);
    }
    
    values.push(userId);
    const { rows } = await pool.query(
      `UPDATE candidates SET ${updates.join(', ')} WHERE user_id = $${paramCount} RETURNING *`,
      values
    );
    res.json(rows[0]);
  } else {
    const parsed = recruiterProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      console.error("Recruiter profile validation error:", parsed.error.issues);
      return res.status(400).json({ 
        error: "Invalid profile data", 
        details: parsed.error.issues 
      });
    }

    const { companyName, position, website } = parsed.data;
    
    // Build dynamic update query based on provided fields
    const updates = [];
    const values = [];
    let paramCount = 1;
    
    if (companyName !== undefined) {
      updates.push(`company_name = $${paramCount++}`);
      values.push(companyName);
    }
    if (position !== undefined) {
      updates.push(`position = $${paramCount++}`);
      values.push(position || null);
    }
    if (website !== undefined) {
      updates.push(`website = $${paramCount++}`);
      values.push(website || null);
    }
    
    if (updates.length === 0) {
      // No updates provided, just return current profile
      const { rows } = await pool.query(
        "SELECT * FROM recruiters WHERE user_id = $1",
        [userId]
      );
      return res.json(rows[0]);
    }
    
    values.push(userId);
    const { rows } = await pool.query(
      `UPDATE recruiters SET ${updates.join(', ')} WHERE user_id = $${paramCount} RETURNING *`,
      values
    );
    res.json(rows[0]);
  }
}));

// === Education endpoints (CANDIDATE only) ===

router.get("/education", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM education WHERE candidate_id = $1 ORDER BY start_date DESC",
    [req.user.id]
  );
  res.json(rows);
}));

const educationSchema = z.object({
  institution: z.string().trim().min(1).max(200),
  degree: z.string().trim().min(1).max(150),
  field: z.string().max(150).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.null()),
  description: z.string().optional(),
});

router.post("/education", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const parsed = educationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid education data", details: parsed.error });
  }

  const { institution, degree, field, startDate, endDate, description } = parsed.data;
  const { rows } = await pool.query(
    `INSERT INTO education (candidate_id, institution, degree, field, start_date, end_date, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [req.user.id, institution, degree, field, startDate, endDate, description]
  );
  res.status(201).json(rows[0]);
}));

router.put("/education/:id", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const parsed = educationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid education data", details: parsed.error });
  }

  const { institution, degree, field, startDate, endDate, description } = parsed.data;
  const { rows } = await pool.query(
    `UPDATE education 
     SET institution = $1, degree = $2, field = $3, start_date = $4, end_date = $5, description = $6
     WHERE education_id = $7 AND candidate_id = $8 
     RETURNING *`,
    [institution, degree, field, startDate, endDate, description, req.params.id, req.user.id]
  );
  
  if (!rows[0]) return res.status(404).json({ error: "Education not found" });
  res.json(rows[0]);
}));

router.delete("/education/:id", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rowCount } = await pool.query(
    "DELETE FROM education WHERE education_id = $1 AND candidate_id = $2",
    [req.params.id, req.user.id]
  );
  
  if (rowCount === 0) return res.status(404).json({ error: "Education not found" });
  res.sendStatus(204);
}));

// === Experience endpoints (CANDIDATE only) ===

router.get("/experience", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM experience WHERE candidate_id = $1 ORDER BY start_date DESC",
    [req.user.id]
  );
  res.json(rows);
}));

const experienceSchema = z.object({
  company: z.string().trim().min(1).max(200),
  position: z.string().trim().min(1).max(150),
  location: z.string().max(150).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.null()),
  isCurrent: z.boolean().default(false),
  description: z.string().optional(),
});

router.post("/experience", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const parsed = experienceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid experience data", details: parsed.error });
  }

  const { company, position, location, startDate, endDate, isCurrent, description } = parsed.data;
  const { rows } = await pool.query(
    `INSERT INTO experience (candidate_id, company, position, location, start_date, end_date, is_current, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.user.id, company, position, location, startDate, endDate, isCurrent, description]
  );
  res.status(201).json(rows[0]);
}));

router.put("/experience/:id", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const parsed = experienceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid experience data", details: parsed.error });
  }

  const { company, position, location, startDate, endDate, isCurrent, description } = parsed.data;
  const { rows } = await pool.query(
    `UPDATE experience 
     SET company = $1, position = $2, location = $3, start_date = $4, end_date = $5, is_current = $6, description = $7
     WHERE experience_id = $8 AND candidate_id = $9 
     RETURNING *`,
    [company, position, location, startDate, endDate, isCurrent, description, req.params.id, req.user.id]
  );
  
  if (!rows[0]) return res.status(404).json({ error: "Experience not found" });
  res.json(rows[0]);
}));

router.delete("/experience/:id", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rowCount } = await pool.query(
    "DELETE FROM experience WHERE experience_id = $1 AND candidate_id = $2",
    [req.params.id, req.user.id]
  );
  
  if (rowCount === 0) return res.status(404).json({ error: "Experience not found" });
  res.sendStatus(204);
}));

// === Skills endpoints (CANDIDATE only) ===

router.get("/skills", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT cs.*, s.name, s.category 
     FROM candidate_skills cs 
     JOIN skills s ON cs.skill_id = s.skill_id 
     WHERE cs.candidate_id = $1`,
    [req.user.id]
  );
  res.json(rows);
}));

const importedSkillsSchema = z.object({
  skillNames: z.array(z.string().trim().min(2).max(100)).max(100),
});

router.post("/skills/import", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const parsed = importedSkillsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid CV skills", details: parsed.error });
  }

  const skillNames = [...new Map(
    parsed.data.skillNames.map(name => [name.toLowerCase(), name])
  ).values()];
  const client = await pool.connect();
  let addedCount = 0;

  try {
    await client.query("BEGIN");
    for (const name of skillNames) {
      const insertedSkill = await client.query(
        `INSERT INTO skills (name, category)
         VALUES ($1, 'Other')
         ON CONFLICT DO NOTHING
         RETURNING skill_id`,
        [name]
      );
      const skill = insertedSkill.rows[0] || (await client.query(
        "SELECT skill_id FROM skills WHERE LOWER(name) = LOWER($1)",
        [name]
      )).rows[0];

      const candidateSkill = await client.query(
        `INSERT INTO candidate_skills (candidate_id, skill_id, level)
         VALUES ($1, $2, 'Intermediate')
         ON CONFLICT (candidate_id, skill_id) DO NOTHING
         RETURNING skill_id`,
        [req.user.id, skill.skill_id]
      );
      if (candidateSkill.rowCount > 0) addedCount++;
    }
    await client.query("COMMIT");
    res.status(201).json({ addedCount });
  } catch (error) {
    await client.query("ROLLBACK").catch(rollbackError => {
      console.error("Could not roll back CV skill import:", rollbackError);
    });
    throw error;
  } finally {
    client.release();
  }
}));

const candidateSkillSchema = z.object({
  skillId: z.number().int().positive(),
  level: z.string().max(30).optional(),
  years: z.number().min(0).max(99).optional(),
});

router.post("/skills", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const parsed = candidateSkillSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid skill data", details: parsed.error });
  }

  const { skillId, level, years } = parsed.data;
  const { rows } = await pool.query(
    `INSERT INTO candidate_skills (candidate_id, skill_id, level, years)
     VALUES ($1, $2, $3, $4) 
     ON CONFLICT (candidate_id, skill_id) 
     DO UPDATE SET level = $3, years = $4
     RETURNING *`,
    [req.user.id, skillId, level, years]
  );
  res.status(201).json(rows[0]);
}));

router.delete("/skills/:skillId", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rowCount } = await pool.query(
    "DELETE FROM candidate_skills WHERE candidate_id = $1 AND skill_id = $2",
    [req.user.id, req.params.skillId]
  );
  
  if (rowCount === 0) return res.status(404).json({ error: "Skill not found" });
  res.sendStatus(204);
}));

module.exports = router;
