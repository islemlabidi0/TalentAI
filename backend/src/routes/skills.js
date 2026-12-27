const router = require("express").Router();
const pool = require("../config/database");

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// Get all skills (public endpoint - no auth required)
router.get("/", handle(async (req, res) => {
  const { category } = req.query;
  
  let query = "SELECT * FROM skills";
  const params = [];
  
  if (category) {
    query += " WHERE category = $1";
    params.push(category);
  }
  
  query += " ORDER BY category, name";
  
  const { rows } = await pool.query(query, params);
  res.json(rows);
}));

// Get skill categories
router.get("/categories", handle(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT DISTINCT category FROM skills WHERE category IS NOT NULL ORDER BY category"
  );
  res.json(rows.map(r => r.category));
}));

// Get skill by ID
router.get("/:id", handle(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM skills WHERE skill_id = $1",
    [req.params.id]
  );
  
  if (!rows[0]) return res.status(404).json({ error: "Skill not found" });
  res.json(rows[0]);
}));

module.exports = router;
