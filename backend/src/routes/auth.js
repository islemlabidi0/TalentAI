const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const { z } = require("zod");
const pool = require("../config/database");
const sendMail = require("../utils/mailer");
const { createToken, useToken } = require("../utils/tokens");
const { requireAuth } = require("../middleware/auth");

const CLIENT = process.env.CLIENT_URL || "http://localhost:5173";
const COOKIE = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  path: "/api/auth",
};

router.use(cookieParser());

// CSRF protection: another website cannot add this header without CORS permission
router.use((req, res, next) =>
  req.method === "GET" || req.get("X-Requested-With") === "fetch"
    ? next()
    : res.status(403).json({ error: "Missing X-Requested-With header" })
);

// works with Express 4 and 5
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

const email = z.string().trim().toLowerCase().email().max(255);
const password = z.string().min(8).max(72);
const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    email,
    password,
    role: z.enum(["CANDIDATE", "RECRUITER"]),
    companyName: z.string().trim().max(150).optional(),
  })
  .refine((d) => d.role !== "RECRUITER" || d.companyName, { message: "companyName is required" });

const publicUser = (u) => ({ id: u.user_id, fullName: u.full_name, email: u.email, role: u.role });

async function startSession(res, user) {
  const refresh = await createToken(user.user_id, "REFRESH", 7 * 24 * 60);
  res.cookie("refresh", refresh, { ...COOKIE, maxAge: 7 * 24 * 60 * 60 * 1000 });
  const accessToken = jwt.sign({ id: user.user_id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "15m" });
  res.json({ accessToken, user: publicUser(user) });
}

async function sendVerification(userId, to, fullName) {
  const token = await createToken(userId, "VERIFY", 24 * 60);
  const link = `${CLIENT}/verify-email?token=${token}`;
  const html = sendMail.templates.verification(fullName, link);
  await sendMail(to, "Verify Your TalentAI Account 🎯", html);
}

router.post("/register", handle(async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid fields", details: parsed.error.issues });
  const d = parsed.data;
  const hash = await bcrypt.hash(d.password, 12);

  const client = await pool.connect();
  let userId;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING user_id",
      [d.fullName, d.email, hash, d.role]
    );
    userId = rows[0].user_id;
    if (d.role === "CANDIDATE") {
      await client.query("INSERT INTO candidates (user_id) VALUES ($1)", [userId]);
    } else {
      await client.query("INSERT INTO recruiters (user_id, company_name) VALUES ($1, $2)", [userId, d.companyName]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") return res.status(409).json({ error: "Email already used" });
    throw err;
  } finally {
    client.release();
  }
  
  await sendVerification(userId, d.email, d.fullName);
  res.status(201).json({ message: "Account created! Please check your email to verify your account." });
}));

router.post("/verify-email", handle(async (req, res) => {
  const userId = await useToken(req.body?.token, "VERIFY");
  if (!userId) return res.status(400).json({ error: "Invalid or expired verification link" });
  
  const { rows } = await pool.query(
    "UPDATE users SET is_verified = TRUE WHERE user_id = $1 RETURNING full_name, email, role",
    [userId]
  );
  
  const user = rows[0];
  if (user) {
    // Send welcome email
    const html = sendMail.templates.welcomeComplete(user.full_name, user.role);
    await sendMail(user.email, "Welcome to TalentAI! 🎉", html);
  }
  
  res.json({ message: "Email verified successfully! You can now log in." });
}));

router.post("/login", handle(async (req, res) => {
  const { rows } = await pool.query("SELECT * FROM users WHERE LOWER(email) = LOWER($1)", [String(req.body?.email ?? "").trim()]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(String(req.body?.password ?? ""), user.password_hash))) {
    return res.status(401).json({ error: "Wrong email or password" });
  }
  if (!user.is_verified) {
    await sendVerification(user.user_id, user.email, user.full_name);
    return res.status(403).json({ error: "Please verify your email first. A new verification link has been sent." });
  }
  await startSession(res, user);
}));

router.post("/refresh", handle(async (req, res) => {
  const userId = await useToken(req.cookies.refresh, "REFRESH");
  if (!userId) return res.status(401).json({ error: "Session expired" });
  const { rows } = await pool.query("SELECT * FROM users WHERE user_id = $1", [userId]);
  await startSession(res, rows[0]);
}));

router.post("/logout", handle(async (req, res) => {
  await useToken(req.cookies.refresh, "REFRESH");
  res.clearCookie("refresh", COOKIE).sendStatus(204);
}));

router.post("/forgot-password", handle(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT user_id, email, full_name FROM users WHERE LOWER(email) = LOWER($1)",
    [String(req.body?.email ?? "").trim()]
  );
  
  if (rows[0]) {
    const token = await createToken(rows[0].user_id, "RESET", 30);
    const link = `${CLIENT}/reset-password?token=${token}`;
    const html = sendMail.templates.passwordReset(rows[0].full_name, link);
    await sendMail(rows[0].email, "Reset Your TalentAI Password 🔐", html);
  }
  
  // Same response either way, so nobody can find out which emails exist
  res.json({ message: "If this account exists, a password reset link has been sent to your email." });
}));

router.post("/reset-password", handle(async (req, res) => {
  const parsed = password.safeParse(req.body?.password);
  if (!parsed.success) return res.status(400).json({ error: "Password must be 8 to 72 characters" });
  const userId = await useToken(req.body.token, "RESET");
  if (!userId) return res.status(400).json({ error: "Invalid or expired reset link" });
  await pool.query("UPDATE users SET password_hash = $1, is_verified = TRUE WHERE user_id = $2",
    [await bcrypt.hash(parsed.data, 12), userId]);
  await pool.query("DELETE FROM auth_tokens WHERE user_id = $1", [userId]); // log out everywhere
  res.json({ message: "Password changed successfully! You can now log in with your new password." });
}));

router.get("/me", requireAuth, handle(async (req, res) => {
  const { rows } = await pool.query("SELECT * FROM users WHERE user_id = $1", [req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: "User not found" });
  res.json(publicUser(rows[0]));
}));

module.exports = router;
