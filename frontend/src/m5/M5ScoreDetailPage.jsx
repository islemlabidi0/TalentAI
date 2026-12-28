import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/jobs.css";
import "./m5.css";

const DECISION_LABEL = {
  PRESELECTED: "Preselected",
  BORDERLINE: "To review",
  REJECTED: "Not retained",
};

function fmtDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export default function M5ScoreDetailPage() {
  const { applicationId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [decision, setDecision] = useState("PRESELECTED");
  const [status, setStatus] = useState("UNDER_REVIEW");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "success" });

  const notify = useCallback((text, type = "success") => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "success" }), 4000);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await api(`/m5/applications/${applicationId}/evaluation`);
      setData(res);
      if (res.evaluation?.decision) setDecision(res.evaluation.decision);
      if (res.application?.status && ["UNDER_REVIEW", "PRESELECTED", "ACCEPTED", "REJECTED"].includes(res.application.status)) {
        setStatus(res.application.status);
      }
    } catch (err) {
      notify(err.message, "error");
    }
  }, [applicationId, notify]);

  useEffect(() => {
    let active = true;
    api(`/m5/applications/${applicationId}/evaluation`)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.evaluation?.decision) setDecision(res.evaluation.decision);
        if (res.application?.status && ["UNDER_REVIEW", "PRESELECTED", "ACCEPTED", "REJECTED"].includes(res.application.status)) {
          setStatus(res.application.status);
        }
      })
      .catch((err) => { if (active) notify(err.message, "error"); });
    return () => { active = false; };
  }, [applicationId, notify]);

  async function saveOverride(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`/m5/applications/${applicationId}/decision`, {
        decision,
        override_reason: reason,
        application_status: status,
      }, "PATCH");
      setReason("");
      await load();
      notify("Manual decision saved (locked from auto re-scoring) and candidate notified.");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function addToPool() {
    try {
      await api("/m5/talent-pool", {
        candidateId: Number(data.application.candidate_id),
        note: `Added from ${data.application.job_title}`,
      });
      await load();
      notify("Candidate added to talent pool.");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <>
      <Header />
      <main className="jobs-page">
        <div className="mb-2">
          <button type="button" className="btn-outline btn-sm" onClick={() => navigate("/recruiter/matching")}>
            ← Back to Ranking
          </button>
        </div>

        {message.text && (
          <div className={`alert ${message.type === "error" ? "alert-error" : "alert-success"}`}>
            {message.text}
          </div>
        )}

        {!data ? (
          <div className="m5-card">Loading score detail...</div>
        ) : (
          <>
            <div className="m5-card">
              <div className="m5-card-head">
                <div>
                  <h2>{data.application.candidate_name}</h2>
                  <p className="text-muted" style={{ fontSize: "0.9rem" }}>
                    {data.application.job_title} · Status: <strong>{data.application.status}</strong> · Source:{" "}
                    <span className="m5-pill neutral">{data.evaluation?.data_source || "—"}</span>
                  </p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="m5-score-big">
                    {data.evaluation ? data.evaluation.compatibility_score : "—"}
                    <span style={{ fontSize: "1rem" }}>/100</span>
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", justifyContent: "flex-end", marginTop: "0.5rem" }}>
                    {data.evaluation?.decision && (
                      <span className={`m5-pill ${data.evaluation.decision}`}>
                        {DECISION_LABEL[data.evaluation.decision] || data.evaluation.decision}
                      </span>
                    )}
                    {data.evaluation?.eliminatory_alert && <span className="m5-pill BORDERLINE">⚠ Review</span>}
                    {data.evaluation?.manual_locked && <span className="m5-pill info">🔒 Manual</span>}
                  </div>
                  {!data.application.in_talent_pool && (
                    <button type="button" className="btn-outline btn-sm mt-1" onClick={addToPool}>
                      + Add to Talent Pool
                    </button>
                  )}
                </div>
              </div>

              {data.evaluation?.eliminatory_alert && (
                <div className="alert alert-warning">
                  <strong>⚠ Eliminatory criterion not met — human review required:</strong>{" "}
                  {(data.evaluation.missed_eliminatory || []).map((m) => m.label).join("; ")}
                </div>
              )}

              {data.evaluation?.override_reason && (
                <div className="alert alert-success">
                  <strong>🔒 Manual decision locked:</strong> {data.evaluation.decision} — {data.evaluation.override_reason}
                </div>
              )}

              {data.evaluation && (
                <div className="m5-grid-2 mt-2">
                  <div>
                    <h3>Sub-scores Breakdown</h3>
                    {[
                      { label: "Skills (40%)", score: data.evaluation.skills_score },
                      { label: "Experience (25%)", score: data.evaluation.experience_score },
                      { label: "Education (15%)", score: data.evaluation.education_score },
                      { label: "Text similarity (20%)", score: data.evaluation.semantic_score },
                    ].map((b) => (
                      <div className="m5-bar-row" key={b.label}>
                        <div className="m5-bar-label">
                          <span>{b.label}</span>
                          <span>{b.score}/100</span>
                        </div>
                        <div className="m5-bar-track">
                          <div className="m5-bar-fill" style={{ width: `${Math.min(100, Math.max(0, b.score))}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <h3>Matched Skills ({(data.evaluation.matched_skills || []).length})</h3>
                    <div className="m5-chip-list mb-2">
                      {(data.evaluation.matched_skills || []).length === 0 ? (
                        <span className="text-muted">None</span>
                      ) : (
                        data.evaluation.matched_skills.map((s, i) => (
                          <span key={i} className={`m5-pill ${s.partial ? "BORDERLINE" : "PRESELECTED"}`}>
                            ✓ {s.name}{s.candidate_level ? ` (${s.candidate_level})` : ""}
                          </span>
                        ))
                      )}
                    </div>
                    <h3>Missing Skills ({(data.evaluation.missing_skills || []).length})</h3>
                    <div className="m5-chip-list">
                      {(data.evaluation.missing_skills || []).length === 0 ? (
                        <span className="text-muted">None</span>
                      ) : (
                        data.evaluation.missing_skills.map((s, i) => (
                          <span key={i} className="m5-pill REJECTED">
                            ✕ {s.name}{s.is_eliminatory ? " ⚠" : ""}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {data.evaluation && (
              <div className="m5-card">
                <h3>Score Explanation</h3>
                <div className="m5-explain">{data.evaluation.explanation}</div>
              </div>
            )}

            <div className="m5-grid-2">
              <form className="m5-card" onSubmit={saveOverride}>
                <h3>Manual Decision (Final Word)</h3>
                <p className="text-muted mb-2" style={{ fontSize: "0.88rem" }}>
                  Saving a manual decision locks it so automatic re-scoring never overwrites it. Changing the application status notifies the candidate.
                </p>
                <div className="mb-2">
                  <label>Decision</label>
                  <select value={decision} onChange={(e) => setDecision(e.target.value)}>
                    <option value="PRESELECTED">Preselected</option>
                    <option value="BORDERLINE">To review</option>
                    <option value="REJECTED">Not retained</option>
                  </select>
                </div>
                <div className="mb-2">
                  <label>Application Status (notifies candidate)</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="UNDER_REVIEW">Under review</option>
                    <option value="PRESELECTED">Preselected</option>
                    <option value="ACCEPTED">Accepted</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>
                <div className="mb-2">
                  <label>Reason *</label>
                  <textarea
                    rows={3}
                    required
                    minLength={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain your decision..."
                  />
                </div>
                <button type="submit" className="btn-primary btn-sm" disabled={saving}>
                  {saving ? "Saving..." : "Save Manual Decision"}
                </button>
              </form>

              <div className="m5-card">
                <h3>Application Status History</h3>
                {data.history.length === 0 ? (
                  <p className="text-muted">No status history recorded.</p>
                ) : (
                  <ul style={{ paddingLeft: "1.25rem", margin: 0 }}>
                    {data.history.map((h) => (
                      <li key={h.history_id} style={{ marginBottom: "0.5rem" }}>
                        <strong>{h.status}</strong>{" "}
                        <span className="text-muted">— {fmtDate(h.changed_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );
}
