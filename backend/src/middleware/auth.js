const jwt = require("jsonwebtoken");

function requireAuth(req, res, next) {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Not authenticated" });
  }
}

const requireRole = (role) => [
  requireAuth,
  (req, res, next) =>
    req.user.role === role ? next() : res.status(403).json({ error: "Forbidden" }),
];

module.exports = { requireAuth, requireRole };
