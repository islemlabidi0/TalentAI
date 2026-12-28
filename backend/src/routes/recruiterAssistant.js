const router = require("express").Router();
const { z } = require("zod");
const { requireRole } = require("../middleware/auth");
const { runRecruiterQuery } = require("../services/textToSql");

const querySchema = z.object({
  prompt: z.string().trim().min(3, "Query must be at least 3 characters long.").max(500),
});

router.use(...requireRole("RECRUITER"));

router.post("/query", async (req, res, next) => {
  const parsed = querySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid query." });
  }

  try {
    const result = await runRecruiterQuery(parsed.data.prompt);
    return res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    return next(err);
  }
});

module.exports = router;
