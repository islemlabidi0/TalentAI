const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const pool = require("../src/config/database");

async function migrateM5() {
  try {
    console.log("Running M5 database migration...");
    const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
    await pool.query(sql);
    console.log("✓ M5 schema is ready.");
  } catch (err) {
    console.error("✗ M5 migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrateM5();
