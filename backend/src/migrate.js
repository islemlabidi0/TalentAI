const fs = require("fs");
const path = require("path");
const pool = require("./config/database");

async function migrate() {
  try {
    console.log("Running database migration...");
    const schema = fs.readFileSync(path.join(__dirname, "../db/schema.sql"), "utf8");
    await pool.query(schema);
    console.log("✓ Base schema is ready.");

    const updates = fs.readFileSync(path.join(__dirname, "../db/add-missing-tables.sql"), "utf8");
    await pool.query(updates);
    console.log("✓ Migration completed successfully!");
  } catch (error) {
    console.error("✗ Migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
