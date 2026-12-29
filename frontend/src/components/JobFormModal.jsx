import { useEffect, useState } from "react";
import { api } from "../auth/api";
import Modal from "./Modal";

const CONTRACT_TYPES = [
  { value: "CDI", label: "Full-Time (CDI)" },
  { value: "CDD", label: "Fixed-Term (CDD)" },
  { value: "Stage / PFE", label: "Internship" },
  { value: "Freelance", label: "Freelance" },
  { value: "Temps partiel", label: "Part-Time" },
];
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
      setError("The borderline threshold must be less than or equal to the preselection threshold.");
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
      setError(err.message || "Error saving job offer.");
    } finally {
      setSaving(false);
    }
  };

  const availableSkills = skills.filter((s) => !form.requirements.some((r) => r.skillId === Number(s.skill_id)));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? "Edit Job" : "New Job"}>
      <form onSubmit={handleSubmit}>
        {error && <div className="error-message">{error}</div>}
        <div className="form-group">
          <label>Title *</label>
          <input type="text" value={form.title} onChange={(e) => updateField("title", e.target.value)}
            placeholder="e.g. Full-Stack React / Node.js Developer" required minLength={3} maxLength={200} />
        </div>
        <div className="form-group">
          <label>Description *</label>
          <textarea value={form.description} onChange={(e) => updateField("description", e.target.value)}
            placeholder="Responsibilities, technical context, and required profile..." required minLength={10} rows={4} />
        </div>
        <div className="job-form-row">
          <div className="form-group">
            <label>Location</label>
            <input type="text" value={form.location} onChange={(e) => updateField("location", e.target.value)}
              placeholder="e.g. Tunis / Hybrid" maxLength={150} />
          </div>
          <div className="form-group">
            <label>Contract Type</label>
            <select value={form.contractType} onChange={(e) => updateField("contractType", e.target.value)}>
              <option value="">Not specified</option>
              {CONTRACT_TYPES.map((ct) => <option key={ct.value} value={ct.value}>{ct.label}</option>)}
            </select>
          </div>
        </div>
        <div className="job-form-row">
          <div className="form-group">
            <label>Deadline</label>
            <input type="date" value={form.deadline} onChange={(e) => updateField("deadline", e.target.value)} />
          </div>
          <div className="form-group">
            <label>Status</label>
            <select value={form.status} onChange={(e) => updateField("status", e.target.value)}>
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>
        </div>
        <div className="job-form-row">
          <div className="form-group">
            <label>Preselection Threshold (%)</label>
            <input type="number" min="0" max="100" value={form.preselectThreshold}
              onChange={(e) => updateField("preselectThreshold", e.target.value)} />
          </div>
          <div className="form-group">
            <label>Borderline Threshold (%)</label>
            <input type="number" min="0" max="100" value={form.borderlineThreshold}
              onChange={(e) => updateField("borderlineThreshold", e.target.value)} />
          </div>
        </div>
        <div className="req-section">
          <label>Required / Preferred Skills</label>
          <div className="req-builder">
            <select value={draftReq.skillId} onChange={(e) => setDraftReq({ ...draftReq, skillId: e.target.value })}>
              <option value="">Select skill...</option>
              {availableSkills.map((s) => <option key={s.skill_id} value={s.skill_id}>{s.name}</option>)}
            </select>
            <select value={draftReq.type} onChange={(e) => setDraftReq({ ...draftReq, type: e.target.value })}>
              <option value="REQUIRED">Required</option>
              <option value="PREFERRED">Preferred</option>
            </select>
            <select value={draftReq.minLevel} onChange={(e) => setDraftReq({ ...draftReq, minLevel: e.target.value })}>
              {LEVELS.map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
            </select>
            <input type="number" min="1" max="5" title="Weight (1 to 5)" value={draftReq.weight}
              onChange={(e) => setDraftReq({ ...draftReq, weight: e.target.value })} />
            <button type="button" className="btn-outline btn-sm" onClick={addRequirement}>+ Add</button>
          </div>
          {form.requirements.length > 0 && (
            <div className="job-tags">
              {form.requirements.map((r) => (
                <span key={r.skillId} className={`req-tag ${r.type.toLowerCase()}`}>
                  {r.skillName} · {r.minLevel} · w.{r.weight}
                  <button type="button" onClick={() => removeRequirement(r.skillId)} aria-label="Remove">×</button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-cancel" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn-save" disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Save" : "Create Job"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
