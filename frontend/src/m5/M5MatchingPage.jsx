import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/jobs.css";
import "./m5.css";

const DECISION_LABEL = {
  PRESELECTED: "Preselected",
  BORDERLINE: "To review",
  REJECTED: "Not retained",
};

const EDUCATION_LEVELS = ["", "High School", "Associate", "Bachelor", "Master", "PhD"];

function fmtDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export default function M5MatchingPage() {
  const navigate = useNavigate();
  const [subTab, setSubTab] = useState("RANKING");
  const [jobs, setJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [ranking, setRanking] = useState([]);
  const [jobInfo, setJobInfo] = useState(null);
  const [criteria, setCriteria] = useState(null);
  const [fieldsText, setFieldsText] = useState("");
  const [showCriteria, setShowCriteria] = useState(false);
  const [filter, setFilter] = useState("");
  const [tasks, setTasks] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "success" });

  const notify = useCallback((text, type = "success") => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "success" }), 4000);
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const list = await api("/m5/jobs");
      setJobs(list);
      setSelectedJobId((prev) => prev || (list[0]?.job_id ? String(list[0].job_id) : ""));
    } catch (err) {
      notify(err.message, "error");
    }
  }, [notify]);

  const loadRanking = useCallback(async () => {
    if (!selectedJobId) return;
    try {
      const q = filter ? `?decision=${filter}` : "";
      const [rankData, critData] = await Promise.all([
        api(`/m5/jobs/${selectedJobId}/ranking${q}`),
        api(`/m5/jobs/${selectedJobId}/criteria`),
      ]);
      setJobInfo(rankData.job);
      setRanking(rankData.ranking);
      setCriteria(critData);
      setFieldsText((critData.education_fields || []).join(", "));
    } catch (err) {
      notify(err.message, "error");
    }
  }, [selectedJobId, filter, notify]);

  const loadTasks = useCallback(async () => {
    try {
      setTasks(await api("/m5/tasks"));
    } catch (err) {
      notify(err.message, "error");
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    api("/m5/jobs")
      .then((list) => {
        if (!active) return;
        setJobs(list);
        setSelectedJobId((prev) => prev || (list[0]?.job_id ? String(list[0].job_id) : ""));
      })
      .catch((err) => { if (active) notify(err.message, "error"); });
    return () => { active = false; };
  }, [notify]);

  useEffect(() => {
    if (!selectedJobId) return;
    let active = true;
    const q = filter ? `?decision=${filter}` : "";
    Promise.all([
      api(`/m5/jobs/${selectedJobId}/ranking${q}`),
      api(`/m5/jobs/${selectedJobId}/criteria`),
    ])
      .then(([rankData, critData]) => {
        if (!active) return;
        setJobInfo(rankData.job);
        setRanking(rankData.ranking);
        setCriteria(critData);
        setFieldsText((critData.education_fields || []).join(", "));
      })
      .catch((err) => { if (active) notify(err.message, "error"); });
    return () => { active = false; };
  }, [selectedJobId, filter, notify]);

  useEffect(() => {
    if (subTab !== "TASKS") return;
    let active = true;
    api("/m5/tasks")
      .then((data) => { if (active) setTasks(data); })
      .catch((err) => { if (active) notify(err.message, "error"); });
    return () => { active = false; };
  }, [subTab, notify]);

  async function handleRescore() {
    if (!selectedJobId) return;
    setBusy(true);
    try {
      await api(`/m5/jobs/${selectedJobId}/rescore`, { runNow: true }, "POST");
      await loadRanking();
      await loadJobs();
      notify("All applications re-scored.");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCriteria(e) {
    e.preventDefault();
    if (!criteria) return;
    setBusy(true);
    try {
      const payload = {
        min_years: criteria.min_years === "" || criteria.min_years === null ? null : Number(criteria.min_years),
        experience_eliminatory: Boolean(criteria.experience_eliminatory),
        education_level: criteria.education_level || null,
        education_fields: fieldsText.split(",").map((s) => s.trim()).filter(Boolean),
        education_eliminatory: Boolean(criteria.education_eliminatory),
        skill_flags: (criteria.requirements || []).map((r) => ({
          skill_id: Number(r.skill_id),
          is_eliminatory: Boolean(r.is_eliminatory),
        })),
      };
      await api(`/m5/jobs/${selectedJobId}/criteria?runNow=true`, payload, "PUT");
      setShowCriteria(false);
      await loadRanking();
      await loadJobs();
      notify("Criteria saved and applications re-scored.");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddToPool(candidateId) {
    try {
      await api("/m5/talent-pool", {
        candidateId: Number(candidateId),
        note: `Saved from ${jobInfo?.title || "ranking"}`,
      });
      await loadRanking();
      notify("Candidate added to talent pool.");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function runWorkerPass() {
    try {
      await api("/m5/tasks/process", { ignoreNextRunAt: true });
      await loadTasks();
      await loadRanking();
      notify("Worker pass completed.");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function computeSampleMetrics() {
    try {
      const res = await api("/m5/metrics", {
        k: 3,
        threshold: 2,
        items: [
          { id: "A", system_score: 88, human_relevance: 3 },
          { id: "B", system_score: 72, human_relevance: 2 },
          { id: "C", system_score: 61, human_relevance: 1 },
          { id: "D", system_score: 38, human_relevance: 0 },
        ],
      });
      setMetrics(res);
    } catch (err) {
      notify(err.message, "error");
    }
  }

  const toggleSkillFlag = (skillId) => {
    setCriteria((prev) => ({
      ...prev,
      requirements: prev.requirements.map((r) =>
        r.skill_id === skillId ? { ...r, is_eliminatory: !r.is_eliminatory } : r
      ),
    }));
  };

  return (
    <>
      <Header />
      <main className="jobs-page">
        <div className="jobs-header">
          <div>
            <h1>AI Matching &amp; Ranking</h1>
            <p>Skills 40% · Experience 25% · Education 15% · Text similarity 20% — personal data excluded</p>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            {subTab === "RANKING" && (
              <>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  disabled={!selectedJobId}
                  onClick={() => setShowCriteria((v) => !v)}
                >
                  {showCriteria ? "Hide Criteria" : "⚙ Matching Criteria"}
                </button>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={!selectedJobId || busy}
                  onClick={handleRescore}
                >
                  {busy ? "Scoring..." : "↻ Re-score All"}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="jobs-tabs">
          <button
            type="button"
            className={`jobs-tab ${subTab === "RANKING" ? "active" : ""}`}
            onClick={() => setSubTab("RANKING")}
          >
            Candidate Ranking
          </button>
          <button
            type="button"
            className={`jobs-tab ${subTab === "TASKS" ? "active" : ""}`}
            onClick={() => setSubTab("TASKS")}
          >
            Tasks &amp; Quality Metrics
          </button>
        </div>

        {message.text && (
          <div className={`alert ${message.type === "error" ? "alert-error" : "alert-success"}`}>
            {message.text}
          </div>
        )}

        {subTab === "RANKING" && (
          <>
            <div className="m5-card">
              <div className="m5-controls">
                <div>
                  <label htmlFor="m5-job-select">Select Offer</label>
                  <select id="m5-job-select" value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                    {jobs.length === 0 && <option value="">No jobs found</option>}
                    {jobs.map((j) => (
                      <option key={j.job_id} value={j.job_id}>
                        {j.title} ({j.applications_count} apps · v{j.criteria_version})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="m5-decision-filter">Filter by Decision</label>
                  <select id="m5-decision-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
                    <option value="">All decisions</option>
                    <option value="PRESELECTED">Preselected</option>
                    <option value="BORDERLINE">To review</option>
                    <option value="REJECTED">Not retained</option>
                  </select>
                </div>
              </div>

              {jobInfo && (
                <p className="text-muted mt-2" style={{ fontSize: "0.88rem" }}>
                  Thresholds: preselected ≥ <strong>{jobInfo.preselect_threshold}</strong> · to review{" "}
                  <strong>{jobInfo.borderline_threshold}</strong>–<strong>{Number(jobInfo.preselect_threshold) - 1}</strong> ·
                  not retained &lt; <strong>{jobInfo.borderline_threshold}</strong> · Criteria version{" "}
                  <strong>v{jobInfo.criteria_version}</strong>
                </p>
              )}
            </div>

            {showCriteria && criteria && (
              <form className="m5-card" onSubmit={handleSaveCriteria}>
                <h3>M5 Matching &amp; Eliminatory Criteria</h3>
                <p className="text-muted mb-2" style={{ fontSize: "0.88rem" }}>
                  Unset minimum experience or education defaults to 100% (not penalized). Eliminatory flags are OFF by
                  default; a missed eliminatory criterion forces human review (&ldquo;To review&rdquo;).
                </p>
                <div className="m5-grid-2">
                  <div>
                    <label>Minimum Experience (years)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="50"
                      placeholder="Leave blank for no minimum"
                      value={criteria.min_years ?? ""}
                      onChange={(e) => setCriteria({ ...criteria, min_years: e.target.value })}
                    />
                    <label style={{ marginTop: "0.6rem", display: "flex", gap: "0.5rem", alignItems: "center", fontWeight: 400 }}>
                      <input
                        type="checkbox"
                        style={{ width: "auto" }}
                        checked={Boolean(criteria.experience_eliminatory)}
                        onChange={(e) => setCriteria({ ...criteria, experience_eliminatory: e.target.checked })}
                      />
                      Eliminatory (send to review if below minimum)
                    </label>
                  </div>
                  <div>
                    <label>Required Education Level</label>
                    <select
                      value={criteria.education_level || ""}
                      onChange={(e) => setCriteria({ ...criteria, education_level: e.target.value || null })}
                    >
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl || "none"} value={lvl}>{lvl || "No minimum"}</option>
                      ))}
                    </select>
                    <input
                      style={{ marginTop: "0.6rem" }}
                      type="text"
                      placeholder="Preferred fields (comma-separated, e.g. Computer Science, AI)"
                      value={fieldsText}
                      onChange={(e) => setFieldsText(e.target.value)}
                    />
                    <label style={{ marginTop: "0.6rem", display: "flex", gap: "0.5rem", alignItems: "center", fontWeight: 400 }}>
                      <input
                        type="checkbox"
                        style={{ width: "auto" }}
                        checked={Boolean(criteria.education_eliminatory)}
                        onChange={(e) => setCriteria({ ...criteria, education_eliminatory: e.target.checked })}
                      />
                      Eliminatory (send to review if below required degree)
                    </label>
                  </div>
                </div>

                <div className="mt-2">
                  <label>Skill Requirements — Eliminatory Flags</label>
                  {criteria.requirements.length === 0 ? (
                    <p className="text-muted">No skill requirements on this job (manage skills in My Jobs).</p>
                  ) : (
                    <div className="m5-chip-list">
                      {criteria.requirements.map((r) => (
                        <label
                          key={r.skill_id}
                          className={`m5-check-chip ${r.is_eliminatory ? "active" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(r.is_eliminatory)}
                            onChange={() => toggleSkillFlag(r.skill_id)}
                          />
                          {r.skill_name} ({r.type})
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-3" style={{ display: "flex", gap: "0.5rem" }}>
                  <button type="submit" className="btn-primary btn-sm" disabled={busy}>Save &amp; Re-score</button>
                  <button type="button" className="btn-outline btn-sm" onClick={() => setShowCriteria(false)}>Cancel</button>
                </div>
              </form>
            )}

            <div className="m5-card">
              {ranking.length === 0 ? (
                <div className="jobs-empty">
                  <h3>No applications yet</h3>
                  <p>Applications submitted for this offer will appear here ranked by AI match score.</p>
                </div>
              ) : (
                <div className="m5-table-wrap">
                  <table className="m5-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Candidate</th>
                        <th>Score</th>
                        <th>Sub-scores (S / E / Ed / T)</th>
                        <th>Decision</th>
                        <th>Source</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranking.map((r, idx) => (
                        <tr key={r.application_id}>
                          <td><strong>{idx + 1}</strong></td>
                          <td>
                            <strong>{r.candidate_name}</strong>
                            <div className="text-muted" style={{ fontSize: "0.84rem" }}>
                              {r.candidate_headline || r.candidate_email}
                            </div>
                          </td>
                          <td>
                            <strong style={{ fontSize: "1.1rem" }}>
                              {r.compatibility_score !== null ? r.compatibility_score : "—"}
                            </strong>
                            <span className="text-muted">/100</span>
                          </td>
                          <td className="text-muted">
                            {r.skills_score ?? "—"} / {r.experience_score ?? "—"} / {r.education_score ?? "—"} / {r.semantic_score ?? "—"}
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                              {r.decision ? (
                                <span className={`m5-pill ${r.decision}`}>
                                  {DECISION_LABEL[r.decision] || r.decision}
                                </span>
                              ) : (
                                <span className="m5-pill neutral">Pending</span>
                              )}
                              {r.eliminatory_alert && <span className="m5-pill BORDERLINE">⚠ Review</span>}
                              {r.manual_locked && <span className="m5-pill info">🔒 Manual</span>}
                            </div>
                          </td>
                          <td>
                            <span className="m5-pill neutral">{r.data_source || "—"}</span>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                onClick={() => navigate(`/recruiter/matching/${r.application_id}`)}
                              >
                                Score Detail
                              </button>
                              {!r.in_talent_pool ? (
                                <button
                                  type="button"
                                  className="btn-outline btn-sm"
                                  onClick={() => handleAddToPool(r.candidate_id)}
                                >
                                  + Talent Pool
                                </button>
                              ) : (
                                <span className="m5-pill info">★ Saved</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {subTab === "TASKS" && (
          <>
            <div className="m5-card">
              <div className="m5-card-head">
                <h2>Background Matching Tasks (max 3 retries)</h2>
                <button type="button" className="btn-primary btn-sm" onClick={runWorkerPass}>
                  ▶ Run Worker Pass
                </button>
              </div>
              {tasks.length === 0 ? (
                <p className="text-muted">No matching tasks recorded yet.</p>
              ) : (
                <div className="m5-table-wrap">
                  <table className="m5-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Type</th>
                        <th>Job</th>
                        <th>Status</th>
                        <th>Attempts</th>
                        <th>Last Error</th>
                        <th>Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tasks.map((t) => (
                        <tr key={t.task_id}>
                          <td>#{t.task_id}</td>
                          <td>{t.task_type}</td>
                          <td>{t.job_title || t.job_id}</td>
                          <td>
                            <span
                              className={`m5-pill ${
                                t.status === "COMPLETED" ? "PRESELECTED" : t.status === "FAILED" ? "REJECTED" : "BORDERLINE"
                              }`}
                            >
                              {t.status}
                            </span>
                          </td>
                          <td>{t.attempts}/{t.max_attempts}</td>
                          <td className="text-muted">{t.last_error || "—"}</td>
                          <td className="text-muted">{fmtDate(t.updated_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="m5-card">
              <div className="m5-card-head">
                <h2>Ranking Quality Metrics</h2>
                <button type="button" className="btn-outline btn-sm" onClick={computeSampleMetrics}>
                  Compute Sample Evaluation
                </button>
              </div>
              {metrics ? (
                <div className="m5-grid-4">
                  <div className="m5-stat-box"><strong>{metrics.ndcg_at_k}</strong><span>NDCG@{metrics.k}</span></div>
                  <div className="m5-stat-box"><strong>{metrics.precision_at_k}</strong><span>Precision@{metrics.k}</span></div>
                  <div className="m5-stat-box"><strong>{metrics.mrr}</strong><span>MRR</span></div>
                  <div className="m5-stat-box"><strong>{metrics.spearman}</strong><span>Spearman Corr.</span></div>
                </div>
              ) : (
                <p className="text-muted">Click the button above or POST to <code>/api/m5/metrics</code> with your hand-ranked set.</p>
              )}
            </div>
          </>
        )}
      </main>
    </>
  );
}
