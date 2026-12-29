import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../auth/api";
import Header from "../components/Header";
import Modal from "../components/Modal";
import "../styles/applicants.css";

const fmtDate = (v) =>
  v ? new Date(v).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "—";
const fmtMonth = (v) =>
  v ? new Date(v).toLocaleDateString("en-US", { year: "numeric", month: "short" }) : "Present";

function ApplicantProfileModal({ detail, loading, error, onClose }) {
  const { profile, application, skills = [], experience = [], education = [] } = detail || {};
  return (
    <Modal isOpen={true} onClose={onClose} title="Candidate Profile">
      {loading ? <p style={{ color: "var(--text-light)" }}>Loading candidate profile...</p>
        : error ? <div className="error-message">{error}</div>
        : profile ? (
        <div className="rappl-modal-body">
          <div className="rappl-profile-head">
            <h3>{profile.full_name}</h3>
            {profile.headline && <p className="rappl-headline">{profile.headline}</p>}
            <div className="rappl-meta" style={{ marginTop: "0.4rem" }}>
              {profile.location && <span>📍 {profile.location}</span>}
              {profile.email && <span>✉️ {profile.email}</span>}
              {profile.phone && <span>📞 {profile.phone}</span>}
            </div>
            {(profile.linkedin || profile.github || profile.portfolio) && (
              <div className="rappl-links">
                {profile.linkedin && <a href={profile.linkedin} target="_blank" rel="noreferrer" className="rappl-link">LinkedIn ↗</a>}
                {profile.github && <a href={profile.github} target="_blank" rel="noreferrer" className="rappl-link">GitHub ↗</a>}
                {profile.portfolio && <a href={profile.portfolio} target="_blank" rel="noreferrer" className="rappl-link">Portfolio ↗</a>}
              </div>
            )}
          </div>
          {application && (
            <div className="rappl-app-bar">
              <span className={`rappl-status ${String(application.status).toLowerCase()}`}>{application.status}</span>
              {application.cv_file_name && <span>CV: <strong>{application.cv_file_name}</strong></span>}
              {application.ats_score !== null && <span className="rappl-ats">ATS {application.ats_score}/100</span>}
            </div>
          )}
          {profile.bio && <section className="rappl-section"><h4>About</h4><p className="rappl-bio">{profile.bio}</p></section>}
          <section className="rappl-section">
            <h4>Skills ({skills.length})</h4>
            {skills.length > 0 ? (
              <div className="rappl-skills">
                {skills.map((s) => (
                  <span key={s.name} className="rappl-skill">
                    {s.name}{s.level ? ` · ${s.level}` : ""}{s.years !== null ? ` · ${s.years}y` : ""}
                  </span>
                ))}
              </div>
            ) : <p className="rappl-bio">No skills listed.</p>}
          </section>
          <section className="rappl-section">
            <h4>Experience ({experience.length})</h4>
            {experience.length > 0 ? (
              <div className="rappl-timeline">
                {experience.map((e, i) => (
                  <div key={i} className="rappl-item">
                    <strong>{e.position} — {e.company}</strong>
                    <div className="rappl-item-sub">
                      {fmtMonth(e.start_date)} – {e.is_current ? "Present" : fmtMonth(e.end_date)}{e.location ? ` · ${e.location}` : ""}
                    </div>
                    {e.description && <p>{e.description}</p>}
                  </div>
                ))}
              </div>
            ) : <p className="rappl-bio">No experience listed.</p>}
          </section>
          <section className="rappl-section">
            <h4>Education ({education.length})</h4>
            {education.length > 0 ? (
              <div className="rappl-timeline">
                {education.map((ed, i) => (
                  <div key={i} className="rappl-item">
                    <strong>{ed.degree}{ed.field ? ` in ${ed.field}` : ""} — {ed.institution}</strong>
                    <div className="rappl-item-sub">{fmtMonth(ed.start_date)} – {fmtMonth(ed.end_date)}</div>
                    {ed.description && <p>{ed.description}</p>}
                  </div>
                ))}
              </div>
            ) : <p className="rappl-bio">No education listed.</p>}
          </section>
        </div>
      ) : null}
    </Modal>
  );
}

export default function JobApplicants() {
  const { jobId } = useParams();
  const [job, setJob] = useState(null);
  const [applicants, setApplicants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    let active = true;
    api(`/recruiter/jobs/${jobId}/applicants`)
      .then((d) => { if (active) { setJob(d.job || null); setApplicants(d.applicants || []); } })
      .catch((err) => { if (active) setError(err.message || "Failed to load applicants."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [jobId]);

  const openProfile = async (candidateId) => {
    setProfileOpen(true); setProfileLoading(true); setProfileError(""); setDetail(null);
    try { setDetail(await api(`/recruiter/jobs/${jobId}/applicants/${candidateId}`)); }
    catch (err) { setProfileError(err.message || "Failed to load candidate profile."); }
    finally { setProfileLoading(false); }
  };

  return (
    <>
      <Header />
      <main className="rappl-page">
        <Link to="/recruiter/jobs" className="rappl-back">← Back to My Jobs</Link>
        {loading ? <div className="loading">Loading applicants...</div>
          : error ? <div className="error-message">{error}</div>
          : (
          <>
            <div className="rappl-header">
              <div>
                <h1>{job?.title || "Job Applicants"}</h1>
                <div className="rappl-header-meta">
                  {job?.status && <span className={`rappl-status ${job.status.toLowerCase()}`}>{job.status}</span>}
                  <span>{applicants.length} applicant(s)</span>
                </div>
              </div>
            </div>
            {applicants.length === 0 ? (
              <div className="rappl-empty"><h3>No candidates have applied to this job yet.</h3><p>Share your published job offer to start receiving applications.</p></div>
            ) : (
              <section className="rappl-grid">
                {applicants.map((a) => (
                  <article key={a.application_id} className="rappl-card">
                    <div className="rappl-card-top">
                      <div><h3>{a.full_name}</h3>{a.headline && <p className="rappl-headline">{a.headline}</p>}</div>
                      <span className={`rappl-status ${String(a.status).toLowerCase()}`}>{a.status}</span>
                    </div>
                    <div className="rappl-meta">
                      {a.location && <span>📍 {a.location}</span>}
                      <span>✉️ {a.email}</span>
                      <span>📅 Applied {fmtDate(a.applied_at)}</span>
                    </div>
                    {a.skills?.length > 0 && (
                      <div className="rappl-skills">
                        {a.skills.slice(0, 6).map((s) => <span key={s} className="rappl-skill">{s}</span>)}
                      </div>
                    )}
                    <div className="rappl-actions">
                      <button type="button" className="btn-primary btn-sm" onClick={() => openProfile(a.candidate_id)}>View Profile</button>
                      <Link to={`/recruiter/matching/${a.application_id}`} className="btn-outline btn-sm">AI Score</Link>
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </main>
      {profileOpen && <ApplicantProfileModal detail={detail} loading={profileLoading} error={profileError} onClose={() => setProfileOpen(false)} />}
    </>
  );
}
