const express = require("express");
const cors = require("cors");
require("dotenv").config();

const pool = require("./src/config/database");
const authRoutes = require("./src/routes/auth");
const profileRoutes = require("./src/routes/profile");
const skillsRoutes = require("./src/routes/skills");
const cvRoutes = require("./src/routes/cv");
const recruiterJobsRoutes = require("./src/routes/recruiterJobs");
const recruiterApplicantsRoutes = require("./src/routes/recruiterApplicants");
const recruiterAssistantRoutes = require("./src/routes/recruiterAssistant");
const jobsRoutes = require("./src/routes/jobs");
const { router: m5Routes, startWorker: startM5Worker } = require("./m5");

const app = express();

// Middleware
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:5173",
  credentials: true,
}));
app.use(express.json());

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Test PostgreSQL connection
app.get("/db-test", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({
      success: true,
      message: "PostgreSQL connected successfully!",
      databaseTime: result.rows[0].now,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/me/profile", profileRoutes);
app.use("/api/skills", skillsRoutes);
app.use("/api/me/cv", cvRoutes);
app.use("/api/recruiter/jobs", recruiterJobsRoutes);
app.use("/api/recruiter/jobs", recruiterApplicantsRoutes);
app.use("/api/recruiter/assistant", recruiterAssistantRoutes);
app.use("/api/jobs", jobsRoutes);
app.use("/api/m5", m5Routes);
app.use("/api/public", require("./src/routes/publicJobs"));

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: "Internal server error",
    message: process.env.NODE_ENV === "development" ? err.message : undefined
  });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`✓ Server running on http://localhost:${PORT}`);
  console.log(`✓ Environment: ${process.env.NODE_ENV || "development"}`);
  if (process.env.M5_WORKER_ENABLED !== "false") {
    startM5Worker();
  }
});
