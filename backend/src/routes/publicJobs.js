const router = require("express").Router();
const pool = require("../config/database");

// Public: no login needed, only safe columns
router.get("/jobs", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT j.job_id, j.title, j.location, j.contract_type, r.company_name
     FROM jobs j JOIN recruiters r ON r.user_id = j.recruiter_id
     WHERE j.status = 'PUBLISHED' AND (j.deadline IS NULL OR j.deadline >= CURRENT_DATE)
     ORDER BY j.job_id DESC LIMIT 6`);
  res.json({ jobs: rows });
});

module.exports = router;