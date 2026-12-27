const crypto = require("crypto");
const pool = require("../config/database");

const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Only the hash is stored, so a database leak does not give usable links
async function createToken(userId, type, minutes) {
  const token = crypto.randomBytes(32).toString("hex");
  await pool.query(
    `INSERT INTO auth_tokens (user_id, type, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + make_interval(mins => $4))`,
    [userId, type, hash(token), minutes]
  );
  return token;
}

// Single use: the token is deleted when read
async function useToken(token, type) {
  const { rows } = await pool.query(
    `DELETE FROM auth_tokens WHERE token_hash = $1 AND type = $2
     RETURNING user_id, expires_at > NOW() AS valid`,
    [hash(String(token ?? "")), type]
  );
  return rows[0]?.valid ? rows[0].user_id : null;
}

module.exports = { createToken, useToken };
