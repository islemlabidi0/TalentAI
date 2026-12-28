import { useEffect, useState } from "react";
import { api } from "../auth/api";
import Header from "../components/Header";
import JobFormModal from "../components/JobFormModal";
import "../styles/jobs.css";

const TABS = [
  { key: "ALL", label: "Toutes" },
  { key: "PUBLISHED", label: "Publiées" },
  { key: "DRAFT", label: "Brouillons" },
  { key: "CLOSED", label: "Fermées" },
];

const STATUS_LABEL = {
  PUBLISHED: "Publiée",
  DRAFT: "Brouillon",
  CLOSED: "Fermée",
};

function formatDeadline(value) {
  if (!value) return "Sans date limite";
  return new Date(value).toLocaleDateString("fr-FR");
}

export default function RecruiterJobs() {
  const [jobs, setJobs] = useState([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ text: "", type: "success" });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);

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
        if (active) notify(err.message || "Erreur de chargement des offres", "error");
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
    notify(editingJob ? "Offre mise à jour." : "Offre créée avec succès.");
  };

  const handleStatusChange = async (job, nextStatus) => {
    try {
      const updated = await api(`/recruiter/jobs/${job.job_id}/status`, { status: nextStatus }, "PATCH");
      setJobs((prev) => prev.map((j) => (j.job_id === updated.job_id ? updated : j)));
      notify(`Statut mis à jour : ${STATUS_LABEL[nextStatus]}.`);
    } catch (err) {
      notify(err.message || "Impossible de changer le statut.", "error");
    }
  };

  const handleDelete = async (job) => {
    if (!window.confirm(`Supprimer l'offre « ${job.title} » ?`)) return;
    try {
      await api(`/recruiter/jobs/${job.job_id}`, undefined, "DELETE");
      setJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      notify("Offre supprimée.");
    } catch (err) {
      notify(err.message || "Impossible de supprimer l'offre.", "error");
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
            <h1>Mes offres d&apos;emploi</h1>
            <p>Créez, publiez et gérez les critères de présélection de vos postes.</p>
          </div>
          <button type="button" className="btn-primary" onClick={openCreate}>
            + Nouvelle offre
          </button>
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
          <div className="loading">Chargement de vos offres...</div>
        ) : filteredJobs.length === 0 ? (
          <div className="jobs-empty">
            <h3>Aucune offre trouvée</h3>
            <p>
              {jobs.length === 0
                ? "Publiez votre première offre pour commencer à recevoir des candidatures."
                : "Aucune offre ne correspond à ce filtre."}
            </p>
            {jobs.length === 0 && (
              <button type="button" className="btn-primary" onClick={openCreate}>
                + Créer ma première offre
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
                  <span>👥 {job.applications_count ?? 0} candidature(s)</span>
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
                  <button type="button" className="btn-outline btn-sm" onClick={() => openEdit(job)}>
                    Modifier
                  </button>
                  {job.status !== "PUBLISHED" && (
                    <button type="button" className="btn-outline btn-sm" onClick={() => handleStatusChange(job, "PUBLISHED")}>
                      Publier
                    </button>
                  )}
                  {job.status === "PUBLISHED" && (
                    <button type="button" className="btn-outline btn-sm" onClick={() => handleStatusChange(job, "CLOSED")}>
                      Fermer
                    </button>
                  )}
                  {job.status !== "DRAFT" && (
                    <button type="button" className="btn-outline btn-sm" onClick={() => handleStatusChange(job, "DRAFT")}>
                      Brouillon
                    </button>
                  )}
                  <button type="button" className="btn-danger btn-sm" onClick={() => handleDelete(job)}>
                    Supprimer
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
    </>
  );
}
