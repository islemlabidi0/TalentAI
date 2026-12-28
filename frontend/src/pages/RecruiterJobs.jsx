import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../auth/api";
import Header from "../components/Header";
import JobFormModal from "../components/JobFormModal";
import RecruiterAssistant from "../components/RecruiterAssistant";
import "../styles/jobs.css";

const TABS = [
  { key: "ALL", label: "All" },
  { key: "PUBLISHED", label: "Published" },
  { key: "DRAFT", label: "Drafts" },
  { key: "CLOSED", label: "Closed" },
];

const STATUS_LABEL = {
  PUBLISHED: "Published",
  DRAFT: "Draft",
  CLOSED: "Closed",
};

function formatDeadline(value) {
  if (!value) return "No deadline";
  return new Date(value).toLocaleDateString("en-US");
}

export default function RecruiterJobs() {
  const [jobs, setJobs] = useState([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ text: "", type: "success" });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const notify = (text, type = "success") => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "success" }), 4000);
  };

  useEffect(() => {
    let active = true;
    api("/recruiter/jobs")
      .then((data) => {
        if (active) setJobs(data);
      })
      .catch((err) => {
        if (active) notify(err.message || "Failed to load job offers.", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openCreate = () => {
    setEditingJob(null);
    setModalOpen(true);
  };

  const openEdit = (job) => {
    setEditingJob(job);
    setModalOpen(true);
  };

  const handleSaved = (savedJob) => {
    setJobs((prev) => {
      const exists = prev.some((j) => j.job_id === savedJob.job_id);
      return exists
        ? prev.map((j) => (j.job_id === savedJob.job_id ? savedJob : j))
        : [savedJob, ...prev];
    });
    notify(editingJob ? "Job offer updated." : "Job offer created successfully.");
  };

  const handleStatusChange = async (job, nextStatus) => {
    try {
      const updated = await api(`/recruiter/jobs/${job.job_id}/status`, { status: nextStatus }, "PATCH");
      setJobs((prev) => prev.map((j) => (j.job_id === updated.job_id ? updated : j)));
      notify(`Status updated: ${STATUS_LABEL[nextStatus]}.`);
    } catch (err) {
      notify(err.message || "Could not update job status.", "error");
    }
  };

  const handleDelete = async (job) => {
    if (!window.confirm(`Delete job offer "${job.title}"?`)) return;
    try {
      await api(`/recruiter/jobs/${job.job_id}`, undefined, "DELETE");
      setJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      notify("Job offer deleted.");
    } catch (err) {
      notify(err.message || "Could not delete job offer.", "error");
    }
  };

  const filteredJobs = filter === "ALL" ? jobs : jobs.filter((j) => j.status === filter);
  const countByStatus = (key) => (key === "ALL" ? jobs.length : jobs.filter((j) => j.status === key).length);

  return (
    <>
      <Header />
      <main className="jobs-page">
        <div className="jobs-header">
          <div>
            <h1>My Job Offers</h1>
            <p>Create, publish, and manage preselection criteria for your positions.</p>
          </div>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button type="button" className="btn-outline" onClick={() => setAssistantOpen(true)}>
              ✨ AI Candidate Assistant
            </button>
            <button type="button" className="btn-primary" onClick={openCreate}>
              + New Job
            </button>
          </div>
        </div>

        {message.text && (
          <div className={message.type === "error" ? "error-message" : "success-message"} style={{ marginBottom: "1rem" }}>
            {message.text}
          </div>
        )}

        <div className="jobs-tabs">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`jobs-tab ${filter === tab.key ? "active" : ""}`}
              onClick={() => setFilter(tab.key)}
            >
              {tab.label} ({countByStatus(tab.key)})
            </button>
          ))}
        </div>

        {loading ? (
          <div className="loading">Loading your job offers...</div>
        ) : filteredJobs.length === 0 ? (
          <div className="jobs-empty">
            <h3>No job offers found</h3>
            <p>
              {jobs.length === 0
                ? "Publish your first job offer to start receiving applications."
                : "No job offers match this filter."}
            </p>
            {jobs.length === 0 && (
              <button type="button" className="btn-primary" onClick={openCreate}>
                + Create my first job
              </button>
            )}
          </div>
        ) : (
          <section className="jobs-grid">
            {filteredJobs.map((job) => (
              <article key={job.job_id} className="job-card">
                <div className="job-card-top">
                  <h3>{job.title}</h3>
                  <span className={`status-badge ${job.status.toLowerCase()}`}>
                    {STATUS_LABEL[job.status] || job.status}
                  </span>
                </div>

                <div className="job-meta">
                  {job.location && <span>📍 {job.location}</span>}
                  {job.contract_type && <span>📄 {job.contract_type}</span>}
                  <span>📅 {formatDeadline(job.deadline)}</span>
                  <span>👥 {job.applications_count ?? 0} applicant(s)</span>
                </div>

                <p className="job-desc">{job.description}</p>

                {job.requirements?.length > 0 && (
                  <div className="job-tags">
                    {job.requirements.map((req) => (
                      <span key={req.requirement_id || req.skill_id} className={`req-tag ${req.type.toLowerCase()}`}>
                        {req.skill_name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="job-actions">
                  <Link to={`/recruiter/jobs/${job.job_id}/applicants`} className="btn-outline btn-sm">
                    View Applicants ({job.applications_count ?? 0})
                  </Link>
                  <button type="button" className="btn-outline btn-sm" onClick={() => openEdit(job)}>
                    Edit
                  </button>
                  {job.status !== "PUBLISHED" && (
                    <button type="button" className="btn-outline btn-sm" onClick={() => handleStatusChange(job, "PUBLISHED")}>
                      Publish
                    </button>
                  )}
                  {job.status === "PUBLISHED" && (
                    <button type="button" className="btn-outline btn-sm" onClick={() => handleStatusChange(job, "CLOSED")}>
                      Close
                    </button>
                  )}
                  {job.status !== "DRAFT" && (
                    <button type="button" className="btn-outline btn-sm" onClick={() => handleStatusChange(job, "DRAFT")}>
                      Draft
                    </button>
                  )}
                  <button type="button" className="btn-danger btn-sm" onClick={() => handleDelete(job)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      {modalOpen && (
        <JobFormModal
          key={editingJob?.job_id ?? "new"}
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          initialJob={editingJob}
          onSaved={handleSaved}
        />
      )}
      <RecruiterAssistant open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </>
  );
}
