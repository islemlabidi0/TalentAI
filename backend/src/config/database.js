const { Pool, types } = require("pg");
require("dotenv").config();

// Keep DATE columns as "YYYY-MM-DD" text. By default pg builds a Date at local midnight, and
// JSON converts it to UTC: in Tunisia, 2024-01-01 became 2023-12-31.
types.setTypeParser(types.builtins.DATE, (value) => value);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.connect()
  .then(client => {
    console.log("PostgreSQL connected successfully!");
    client.release();
  })
  .catch(err => {
    console.error("Database connection error:", err.message);
  });

module.exports = pool;