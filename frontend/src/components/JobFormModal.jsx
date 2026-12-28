import { useEffect, useState } from "react";
import { api } from "../auth/api";
import Modal from "./Modal";

const CONTRACT_TYPES = ["CDI", "CDD", "Stage / PFE", "Freelance", "Temps partiel"];
const LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"];

function buildInitialForm(job) {
  if (!job) {
    return {
      title: "", description: "", location: "", contractType: "CDI",
      deadline: "", status: "DRAFT", preselectThreshold: 70, borderlineThreshold: 50, requirements: [],
    };
  }
  return {
    title: job.title || "", description: job.description || "", location: job.location || "",
    contractType: job.contract_type || "", deadline: job.deadline ? String(job.deadline).slice(0, 10) : "",
    status: job.status || "DRAFT", preselectThreshold: Number(job.preselect_threshold ?? 70),
    borderlineThreshold: Number(job.borderline_threshold ?? 50),
    requirements: (job.requirements || []).map((r) => ({
      skillId: Number(r.skill_id), skillName: r.skill_name, type: r.type,
      minLevel: r.min_level || "INTERMEDIATE", weight: Number(r.weight ?? 1),
    })),
  };
}

export default function JobFormModal({ isOpen, onClose, initialJob, onSaved }) {
  const isEdit = Boolean(initialJob);
  const [form, setForm] = useState(() => buildInitialForm(initialJob));
  const [skills, setSkills] = useState([]);
  const [draftReq, setDraftReq] = useState({ skillId: "", type: "REQUIRED", minLevel: "INTERMEDIATE", weight: 1 });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api("/skills").then((data) => { if (active) setSkills(data); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const updateField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const addRequirement = () => {
    const id = Number(draftReq.skillId);
    if (!id || form.requirements.some((r) => r.skillId === id)) return;
    const skill = skills.find((s) => Number(s.skill_id) === id);
    setForm((prev) => ({
      ...prev,
      requirements: [...prev.requirements, {
        skillId: id, skillName: skill?.name || `Skill #${id}`,
        type: draftReq.type, minLevel: draftReq.minLevel, weight: Number(draftReq.weight) || 1,
      }],
    }));
    setDraftReq({ skillId: "", type: "REQUIRED", minLevel: "INTERMEDIATE", weight: 1 });
  };

  const removeRequirement = (skillId) =>
    setForm((prev) => ({ ...prev, requirements: prev.requirements.filter((r) => r.skillId !== skillId) }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const preselect = Number(form.preselectThreshold);
    const borderline = Number(form.borderlineThreshold);
    if (borderline > preselect) {
      setError("Le seuil borderline doit être inférieur ou égal au seuil de présélection.");
      return;
    }
    const payload = {
      title: form.title, description: form.description, location: form.location || null,
      contractType: form.contractType || null, deadline: form.deadline || null, status: form.status,
      preselectThreshold: preselect, borderlineThreshold: borderline,
      requirements: form.requirements.map((r) => ({
        skillId: r.skillId, type: r.type, minLevel: r.minLevel || null, weight: r.weight,
      })),
    };
    setSaving(true);
    try {
      const saved = isEdit
        ? await api(`/recruiter/jobs/${initialJob.job_id}`, payload, "PUT")
        : await api("/recruiter/jobs", payload, "POST");
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message || "Erreur lors de l'enregistrement de l'offre.");
    } finally {
      setSaving(false);
    }
  };

  const availableSkills = skills.filter((s) => !form.requirements.some((r) => r.skillId === Number(s.skill_id)));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? "Modifier l'offre" : "Nouvelle offre"}>
      <form onSubmit={handleSubmit}>
        {error && <div className="error-message">{error}</div>}
        <div className="form-group">
          <label>Titre *</label>
          <input type="text" value={form.title} onChange={(e) => updateField("title", e.target.value)}
            placeholder="ex. Développeur Full-Stack React / Node.js" required minLength={3} maxLength={200} />
        </div>
        <div className="form-group">
          <label>Description *</label>
          <textarea value={form.description} onChange={(e) => updateField("description", e.target.value)}
            placeholder="Missions, contexte technique et profil recherché..." required minLength={10} rows={4} />
        </div>
        <div className="job-form-row">
          <div className="form-group">
            <label>Lieu</label>
            <input type="text" value={form.location} onChange={(e) => updateField("location", e.target.value)}
              placeholder="ex. Tunis / Hybride" maxLength={150} />
          </div>
          <div className="form-group">
            <label>Type de contrat</label>
            <select value={form.contractType} onChange={(e) => updateField("contractType", e.target.value)}>
              <option value="">Non précisé</option>
              {CONTRACT_TYPES.map((ct) => <option key={ct} value={ct}>{ct}</option>)}
            </select>
          </div>
        </div>
        <div className="job-form-row">
          <div className="form-group">
            <label>Date limite</label>
            <input type="date" value={form.deadline} onChange={(e) => updateField("deadline", e.target.value)} />
          </div>
          <div className="form-group">
            <label>Statut</label>
            <select value={form.status} onChange={(e) => updateField("status", e.target.value)}>
              <option value="DRAFT">Brouillon</option>
              <option value="PUBLISHED">Publiée</option>
              <option value="CLOSED">Fermée</option>
            </select>
          </div>
        </div>
        <div className="job-form-row">
          <div className="form-group">
            <label>Seuil présélection (%)</label>
            <input type="number" min="0" max="100" value={form.preselectThreshold}
              onChange={(e) => updateField("preselectThreshold", e.target.value)} />
          </div>
          <div className="form-group">
            <label>Seuil borderline (%)</label>
            <input type="number" min="0" max="100" value={form.borderlineThreshold}
              onChange={(e) => updateField("borderlineThreshold", e.target.value)} />
          </div>
        </div>
        <div className="req-section">
          <label>Compétences requises / souhaitées</label>
          <div className="req-builder">
            <select value={draftReq.skillId} onChange={(e) => setDraftReq({ ...draftReq, skillId: e.target.value })}>
              <option value="">Compétence...</option>
              {availableSkills.map((s) => <option key={s.skill_id} value={s.skill_id}>{s.name}</option>)}
            </select>
            <select value={draftReq.type} onChange={(e) => setDraftReq({ ...draftReq, type: e.target.value })}>
              <option value="REQUIRED">Requise</option>
              <option value="PREFERRED">Souhaitée</option>
            </select>
            <select value={draftReq.minLevel} onChange={(e) => setDraftReq({ ...draftReq, minLevel: e.target.value })}>
              {LEVELS.map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
            </select>
            <input type="number" min="1" max="5" title="Poids (1 à 5)" value={draftReq.weight}
              onChange={(e) => setDraftReq({ ...draftReq, weight: e.target.value })} />
            <button type="button" className="btn-outline btn-sm" onClick={addRequirement}>+ Ajouter</button>
          </div>
          {form.requirements.length > 0 && (
            <div className="job-tags">
              {form.requirements.map((r) => (
                <span key={r.skillId} className={`req-tag ${r.type.toLowerCase()}`}>
                  {r.skillName} · {r.minLevel} · p.{r.weight}
                  <button type="button" onClick={() => removeRequirement(r.skillId)} aria-label="Retirer">×</button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-cancel" onClick={onClose} disabled={saving}>Annuler</button>
          <button type="submit" className="btn-save" disabled={saving}>
            {saving ? "Enregistrement..." : isEdit ? "Enregistrer" : "Créer l'offre"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
