import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/candidateJobs.css";

const CONTRACT_TYPES = [
  { value: "CDI", label: "Full-Time (CDI)" },
  { value: "CDD", label: "Fixed-Term (CDD)" },
  { value: "Stage / PFE", label: "Internship" },
  { value: "Freelance", label: "Freelance" },
  { value: "Temps partiel", label: "Part-Time" },
];
const formatDeadline = (val) =>
  val ? new Date(val).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "Open";

function buildJobsUrl({ q, skill, contractType }) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (skill) params.set("skill", skill);
  if (contractType) params.set("contract_type", contractType);
  const qs = params.toString();
  return qs ? `/jobs?${qs}` : "/jobs";
}

export default function CandidateJobs() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [skills, setSkills] = useState([]);
  const [draftQ, setDraftQ] = useState("");
  const [filters, setFilters] = useState({ q: "", skill: "", contractType: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("/skills").then((data) => { if (active) setSkills(Array.isArray(data) ? data.slice(0, 18) : []); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    api(buildJobsUrl(filters))
      .then((data) => { if (active) { setJobs(data.jobs || []); setError(""); } })
      .catch((err) => { if (active) setError(err.message || "Failed to load jobs."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters]);

  const handleSearch = (e) => { e.preventDefault(); setLoading(true); setFilters((p) => ({ ...p, q: draftQ })); };
  const toggleSkill = (name) => { setLoading(true); setFilters((p) => ({ ...p, skill: p.skill === name ? "" : name })); };
  const handleContractChange = (v) => { setLoading(true); setFilters((p) => ({ ...p, contractType: v })); };
  const clearFilters = () => { setLoading(true); setDraftQ(""); setFilters({ q: "", skill: "", contractType: "" }); };
  const hasFilters = Boolean(filters.q.trim() || filters.skill || filters.contractType);

  return (
    <>
      <Header />
      <main className="cjobs-page">
        <div className="cjobs-header">
          <h1>Explore Open Positions</h1>
          <p>Discover the latest published opportunities and apply in one click.</p>
        </div>

        <form className="cjobs-search-bar" onSubmit={handleSearch}>
          <input type="text" value={draftQ} onChange={(e) => setDraftQ(e.target.value)}
            placeholder="Search by title, skill, company, or location..." />
          <select value={filters.contractType} onChange={(e) => handleContractChange(e.target.value)}>
            <option value="">All contract types</option>
            {CONTRACT_TYPES.map((ct) => <option key={ct.value} value={ct.value}>{ct.label}</option>)}
          </select>
          <button type="submit" className="btn-primary">Search</button>
          <button type="button" className="btn-outline" onClick={clearFilters} disabled={!hasFilters && !draftQ}>Clear</button>
        </form>

        {skills.length > 0 && (
          <div className="cjobs-tags-bar">
            <span className="cjobs-tags-label">Filter by skill:</span>
            {skills.map((s) => (
              <button key={s.skill_id} type="button"
                className={`cjobs-skill-pill ${filters.skill === s.name ? "active" : ""}`}
                onClick={() => toggleSkill(s.name)}>{s.name}</button>
            ))}
          </div>
        )}

        {error && <div className="error-message" style={{ marginBottom: "1rem" }}>{error}</div>}

        {loading ? (
          <div className="loading">Loading open positions...</div>
        ) : jobs.length === 0 ? (
          <div className="cjobs-empty">
            <h3>No jobs match your search criteria.</h3>
            <p>Try adjusting your keywords or clearing the active filters.</p>
            {hasFilters && <button type="button" className="btn-primary" onClick={clearFilters}>Clear Filters</button>}
          </div>
        ) : (
          <section className="cjobs-grid">
            {jobs.map((job) => (
              <article key={job.job_id} className="cjobs-card" onClick={() => navigate(`/jobs/${job.job_id}`)}>
                <div className="cjobs-card-top">
                  <div>
                    <h3>{job.title}</h3>
                    <p className="cjobs-company">{job.company_name}</p>
                  </div>
                  {job.has_applied && <span className="cjobs-badge-applied">Applied</span>}
                </div>
                <div className="cjobs-meta">
                  {job.location && <span>📍 {job.location}</span>}
                  {job.contract_type && <span>📄 {job.contract_type}</span>}
                  <span>📅 {formatDeadline(job.deadline)}</span>
                </div>
                <p className="cjobs-desc">{job.description}</p>
                {job.requirements?.length > 0 && (
                  <div className="cjobs-reqs">
                    {job.requirements.slice(0, 6).map((r) => (
                      <span key={r.skill_id} className={`cjobs-req ${r.type.toLowerCase()}`}>{r.skill_name}</span>
                    ))}
                  </div>
                )}
                <div className="cjobs-card-footer">
                  <Link to={`/jobs/${job.job_id}`} className="btn-outline" onClick={(e) => e.stopPropagation()}>
                    View Details
                  </Link>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
    </>
  );
}
