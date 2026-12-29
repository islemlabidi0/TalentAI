import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import Header from "../components/Header";
import "../styles/candidateJobs.css";

const formatDeadline = (val) =>
  val ? new Date(val).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "No deadline";

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const isCandidate = user?.role === "CANDIDATE";

  const [job, setJob] = useState(null);
  const [cvs, setCvs] = useState([]);
  const [selectedCvId, setSelectedCvId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);
  const [applyMsg, setApplyMsg] = useState({ text: "", type: "success" });

  useEffect(() => {
    let active = true;
    const cvReq = isCandidate ? api("/me/cv").catch(() => []) : Promise.resolve([]);
    Promise.all([api(`/jobs/${id}`), cvReq])
      .then(([jobData, cvList]) => {
        if (!active) return;
        setJob(jobData.job || null);
        const list = Array.isArray(cvList) ? cvList : [];
        setCvs(list);
        const defaultCv = list.find((c) => c.is_default) || list[0];
        if (defaultCv) setSelectedCvId(String(defaultCv.cv_id));
      })
      .catch((err) => { if (active) setError(err.message || "Job not found."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, isCandidate]);

  const handleApply = async () => {
    setApplyMsg({ text: "", type: "success" });
    setApplying(true);
    try {
      const payload = selectedCvId ? { cv_id: Number(selectedCvId) } : {};
      const data = await api(`/jobs/${id}/apply`, payload, "POST");
      setJob((p) => ({ ...p, has_applied: true, application_status: data.application?.status || "SUBMITTED" }));
      setApplyMsg({ text: "Application submitted successfully!", type: "success" });
    } catch (err) {
      setApplyMsg({ text: err.message || "Could not submit your application.", type: "error" });
    } finally {
      setApplying(false);
    }
  };

  return (
    <>
      <Header />
      <main className="cjobs-page">
        <Link to={isCandidate ? "/candidate/jobs" : "/recruiter/jobs"} className="cjobs-back">← Back to Jobs</Link>
        {loading ? (
          <div className="loading">Loading job details...</div>
        ) : error || !job ? (
          <div className="cjobs-empty"><h3>Job unavailable</h3><p>{error || "This job posting could not be found."}</p></div>
        ) : (
          <article className="cjobs-detail">
            <div className="cjobs-card-top">
              <div>
                <h1>{job.title}</h1>
                <p className="cjobs-company">
                  {job.company_name}
                  {job.website && <> · <a href={job.website} target="_blank" rel="noopener noreferrer">Website</a></>}
                </p>
              </div>
              {job.has_applied && <span className="cjobs-badge-applied">Applied — {job.application_status || "SUBMITTED"}</span>}
            </div>
            <div className="cjobs-meta">
              {job.location && <span>📍 {job.location}</span>}
              {job.contract_type && <span>📄 {job.contract_type}</span>}
              <span>📅 Deadline: {formatDeadline(job.deadline)}</span>
            </div>
            <section>
              <h2>Job Description</h2>
              <p className="cjobs-detail-desc">{job.description}</p>
            </section>
            <section>
              <h2>Skills &amp; Requirements</h2>
              {job.requirements?.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                  {job.requirements.map((r) => (
                    <div key={r.skill_id} className="cjobs-detail-req">
                      <strong>{r.skill_name}</strong>
                      <span className={`cjobs-req ${r.type.toLowerCase()}`}>
                        {r.type === "REQUIRED" ? "Required" : "Preferred"}
                      </span>
                      <small>Level: {r.min_level || "Any"} · Weight: {Number(r.weight ?? 1)}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ color: "var(--text-light)" }}>No specific skills listed for this role.</p>
              )}
            </section>
            {isCandidate && (
              <section className="cjobs-apply-box">
                <h2>Apply for this position</h2>
                {applyMsg.text && <div className={applyMsg.type === "error" ? "error-message" : "success-message"}>{applyMsg.text}</div>}
                {job.has_applied ? (
                  <div className="cjobs-apply-row">
                    <span className="cjobs-badge-applied">Applied — {job.application_status || "SUBMITTED"}</span>
                    <button type="button" className="btn-primary" disabled>Already Applied</button>
                  </div>
                ) : cvs.length === 0 ? (
                  <p style={{ margin: 0, color: "var(--text-light)" }}>
                    You need to upload a CV before applying. <Link to="/candidate">Go to your profile to upload a CV →</Link>
                  </p>
                ) : (
                  <div className="cjobs-apply-row">
                    <select value={selectedCvId} onChange={(e) => setSelectedCvId(e.target.value)} disabled={applying}>
                      {cvs.map((cv) => (
                        <option key={cv.cv_id} value={cv.cv_id}>{cv.file_name}{cv.is_default ? " (Default)" : ""}</option>
                      ))}
                    </select>
                    <button type="button" className="btn-primary" onClick={handleApply} disabled={applying}>
                      {applying ? "Submitting..." : "Apply Now"}
                    </button>
                  </div>
                )}
              </section>
            )}
          </article>
        )}
      </main>
    </>
  );
}
