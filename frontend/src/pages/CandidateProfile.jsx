import { useEffect, useState } from "react";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import Header from "../components/Header";
import Modal from "../components/Modal";
import "../styles/profile.css";

export default function CandidateProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState({});
  const [education, setEducation] = useState([]);
  const [experience, setExperience] = useState([]);
  const [skills, setSkills] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");

  // Modal states
  const [isEditingBasicInfo, setIsEditingBasicInfo] = useState(false);
  const [isAddingEducation, setIsAddingEducation] = useState(false);
  const [isEditingEducation, setIsEditingEducation] = useState(false);
  const [isAddingExperience, setIsAddingExperience] = useState(false);
  const [isEditingExperience, setIsEditingExperience] = useState(false);
  const [isAddingSkill, setIsAddingSkill] = useState(false);

  // Form states
  const [basicForm, setBasicForm] = useState({});
  const [educationForm, setEducationForm] = useState({});
  const [experienceForm, setExperienceForm] = useState({});
  const [skillForm, setSkillForm] = useState({ skill_id: "", proficiency_level: "INTERMEDIATE", years_of_experience: 1 });

  const [editingId, setEditingId] = useState(null);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const [profileData, educationData, experienceData, skillsData, availableSkillsData] = await Promise.all([
          api("/me/profile"),
          api("/me/profile/education"),
          api("/me/profile/experience"),
          api("/me/profile/skills"),
          api("/skills"),
        ]);
        if (!active) return;
        setProfile(profileData);
        setBasicForm(profileData);
        setEducation(educationData);
        setExperience(experienceData);
        setSkills(skillsData);
        setAvailableSkills(availableSkillsData);
      } catch (error) {
        if (active) setMessage(`Could not load your profile: ${error.message}`);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const updateBasicInfo = async (e) => {
    e.preventDefault();
    setSaving(true);
    
    try {
      // Send the data - keep empty strings as is for now
      const dataToSend = {
        phone: basicForm.phone,
        location: basicForm.location,
        headline: basicForm.headline,
        bio: basicForm.bio,
        linkedin: basicForm.linkedin,
        github: basicForm.github,
        portfolio: basicForm.portfolio,
      };
      
      console.log("Sending data:", dataToSend);
      
      const updatedProfile = await api("/me/profile", dataToSend, "PUT");
      setProfile(updatedProfile);
      setBasicForm(updatedProfile);
      setMessageType("success");
      setMessage("✓ Profile updated successfully!");
      setIsEditingBasicInfo(false);
      
      // Auto-dismiss after 4 seconds
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      console.error("Update error:", error);
      const errorMsg = error.message || "Failed to update profile";
      setMessageType("error");
      setMessage(errorMsg);
      
      // Auto-dismiss errors after 5 seconds
      setTimeout(() => setMessage(""), 5000);
    } finally {
      setSaving(false);
    }
  };

  const addEducation = async (e) => {
    e.preventDefault();
    try {
      const created = await api("/me/profile/education", {
        institution: educationForm.school,
        degree: educationForm.degree,
        field: educationForm.field_of_study,
        startDate: educationForm.start_date ? `${educationForm.start_date}-01` : undefined,
        endDate: educationForm.currently_studying || !educationForm.end_date
          ? null
          : `${educationForm.end_date}-01`,
        description: educationForm.description,
      });
      setEducation((items) => [created, ...items]);
      setMessageType("success");
      setMessage("✓ Education added successfully!");
      setIsAddingEducation(false);
      setEducationForm({});
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const updateEducation = async (e) => {
    e.preventDefault();
    try {
      const updated = await api(`/me/profile/education/${editingId}`, {
        institution: educationForm.school,
        degree: educationForm.degree,
        field: educationForm.field_of_study,
        startDate: educationForm.start_date ? `${educationForm.start_date}-01` : undefined,
        endDate: educationForm.currently_studying || !educationForm.end_date
          ? null
          : `${educationForm.end_date}-01`,
        description: educationForm.description,
      }, "PUT");
      setEducation((items) => items.map((item) => item.education_id === editingId ? updated : item));
      setMessageType("success");
      setMessage("✓ Education updated successfully!");
      setIsEditingEducation(false);
      setEducationForm({});
      setEditingId(null);
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const deleteEducation = async (id) => {
    if (!confirm("Are you sure you want to delete this education?")) return;
    try {
      await api(`/me/profile/education/${id}`, undefined, "DELETE");
      setEducation((items) => items.filter((item) => item.education_id !== id));
      setMessageType("success");
      setMessage("✓ Education deleted successfully!");
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const addExperience = async (e) => {
    e.preventDefault();
    try {
      const created = await api("/me/profile/experience", {
        company: experienceForm.company,
        position: experienceForm.position,
        location: experienceForm.location,
        startDate: `${experienceForm.start_date}-01`,
        endDate: experienceForm.currently_working || !experienceForm.end_date
          ? null
          : `${experienceForm.end_date}-01`,
        isCurrent: Boolean(experienceForm.currently_working),
        description: experienceForm.description,
      });
      setExperience((items) => [created, ...items]);
      setMessageType("success");
      setMessage("✓ Experience added successfully!");
      setIsAddingExperience(false);
      setExperienceForm({});
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const updateExperience = async (e) => {
    e.preventDefault();
    try {
      const updated = await api(`/me/profile/experience/${editingId}`, {
        company: experienceForm.company,
        position: experienceForm.position,
        location: experienceForm.location,
        startDate: `${experienceForm.start_date}-01`,
        endDate: experienceForm.currently_working || !experienceForm.end_date
          ? null
          : `${experienceForm.end_date}-01`,
        isCurrent: Boolean(experienceForm.currently_working),
        description: experienceForm.description,
      }, "PUT");
      setExperience((items) => items.map((item) => item.experience_id === editingId ? updated : item));
      setMessageType("success");
      setMessage("✓ Experience updated successfully!");
      setIsEditingExperience(false);
      setExperienceForm({});
      setEditingId(null);
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const deleteExperience = async (id) => {
    if (!confirm("Are you sure you want to delete this experience?")) return;
    try {
      await api(`/me/profile/experience/${id}`, undefined, "DELETE");
      setExperience((items) => items.filter((item) => item.experience_id !== id));
      setMessageType("success");
      setMessage("✓ Experience deleted successfully!");
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const addSkill = async (e) => {
    e.preventDefault();
    try {
      await api("/me/profile/skills", {
        skillId: Number(skillForm.skill_id),
        level: skillForm.proficiency_level,
        years: Number(skillForm.years_of_experience),
      });
      const updatedSkills = await api("/me/profile/skills");
      setSkills(updatedSkills);
      setMessageType("success");
      setMessage("✓ Skill added successfully!");
      setIsAddingSkill(false);
      setSkillForm({ skill_id: "", proficiency_level: "INTERMEDIATE", years_of_experience: 1 });
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  const removeSkill = async (skillId) => {
    if (!confirm("Are you sure you want to remove this skill?")) return;
    try {
      await api(`/me/profile/skills/${skillId}`, undefined, "DELETE");
      setSkills((items) => items.filter((item) => item.skill_id !== skillId));
      setMessageType("success");
      setMessage("✓ Skill removed successfully!");
      setTimeout(() => setMessage(""), 4000);
    } catch (error) {
      setMessageType("error");
      setMessage(error.message);
      setTimeout(() => setMessage(""), 5000);
    }
  };

  if (loading) return <div className="loading">Loading your profile...</div>;

  const fullName = user?.fullName || "Candidate";
  const initials = fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const formatDate = (value) => value
    ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    : "Present";

  return (
    <>
      <Header />
      {message && (
        <div className={`message ${messageType === "success" ? "success-message" : "error-message"}`}>
          {message}
        </div>
      )}
      <div className="profile-wrapper">

        {/* Sidebar */}
        <aside className="profile-sidebar">
          <div className="sidebar-avatar">
            <div className="avatar-circle">{initials}</div>
            <h2>{fullName}</h2>
            {profile?.headline && <p className="sidebar-headline">{profile.headline}</p>}
          </div>

          <div className="sidebar-info">
            {profile?.location && (
              <div className="sidebar-item">
                <span className="icon">📍</span>
                <span>{profile.location}</span>
              </div>
            )}
            {profile?.phone && (
              <div className="sidebar-item">
                <span className="icon">📞</span>
                <span>{profile.phone}</span>
              </div>
            )}
            {user?.email && (
              <div className="sidebar-item">
                <span className="icon">✉️</span>
                <span>{user.email}</span>
              </div>
            )}
          </div>

          {(profile?.linkedin || profile?.github || profile?.portfolio) && (
            <div className="sidebar-links">
              {profile.linkedin && (
                <a href={profile.linkedin} target="_blank" rel="noopener noreferrer" className="social-link linkedin">
                  LinkedIn
                </a>
              )}
              {profile.github && (
                <a href={profile.github} target="_blank" rel="noopener noreferrer" className="social-link github">
                  GitHub
                </a>
              )}
              {profile.portfolio && (
                <a href={profile.portfolio} target="_blank" rel="noopener noreferrer" className="social-link portfolio">
                  Portfolio
                </a>
              )}
            </div>
          )}

          <button className="btn-edit-sidebar" onClick={() => { setBasicForm({ ...profile }); setIsEditingBasicInfo(true); }}>
            Edit Profile
          </button>
        </aside>

        {/* Main Content */}
        <main className="profile-main">
          {/* About Section */}
          <section className="profile-card about-card">
            <h3>About Me</h3>
            {profile?.bio ? (
              <p className="bio-text">{profile.bio}</p>
            ) : (
              <p className="empty-text">Tell us about yourself...</p>
            )}
          </section>

          {/* Skills Section */}
          <section className="profile-card skills-card">
            <div className="card-header">
              <h3>Skills & Expertise</h3>
              <button className="btn-add" onClick={() => setIsAddingSkill(true)}>+ Add Skill</button>
            </div>
            {skills.length > 0 ? (
              <div className="skills-cloud">
                {skills.map((skill) => (
                  <div key={skill.skill_id} className={`skill-pill ${(skill.level || "intermediate").toLowerCase()}`}>
                    <span className="skill-name">{skill.name}</span>
                    <span className="skill-meta">{skill.level || "Level not set"} • {skill.years ?? 0}y</span>
                    <button className="skill-remove" onClick={() => removeSkill(skill.skill_id)}>×</button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <p>No skills added yet</p>
                <button className="btn-secondary" onClick={() => setIsAddingSkill(true)}>Add Your First Skill</button>
              </div>
            )}
          </section>

          {/* Experience Section */}
          <section className="profile-card experience-card">
            <div className="card-header">
              <h3>Work Experience</h3>
              <button className="btn-add" onClick={() => { setExperienceForm({}); setIsAddingExperience(true); }}>+ Add Experience</button>
            </div>
            {experience.length > 0 ? (
              <div className="timeline-modern">
                {experience.map((exp) => (
                  <div key={exp.experience_id} className="timeline-modern-item">
                    <div className="timeline-dot"></div>
                    <div className="timeline-content-modern">
                      <div className="timeline-header-modern">
                        <div>
                          <h4>{exp.position}</h4>
                          <p className="company-name">{exp.company}</p>
                          <p className="date-range">
                            {formatDate(exp.start_date)} - {exp.is_current ? "Present" : formatDate(exp.end_date)}
                          </p>
                        </div>
                        <div className="timeline-actions-modern">
                          <button onClick={() => {
                            setExperienceForm({
                              ...exp,
                              start_date: String(exp.start_date || "").slice(0, 7),
                              end_date: String(exp.end_date || "").slice(0, 7),
                              currently_working: exp.is_current,
                            });
                            setEditingId(exp.experience_id);
                            setIsEditingExperience(true);
                          }}>✏️</button>
                          <button onClick={() => deleteExperience(exp.experience_id)}>🗑️</button>
                        </div>
                      </div>
                      {exp.description && <p className="description-text">{exp.description}</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <p>No work experience added yet</p>
                <button className="btn-secondary" onClick={() => { setExperienceForm({}); setIsAddingExperience(true); }}>Add Your First Job</button>
              </div>
            )}
          </section>

          {/* Education Section */}
          <section className="profile-card education-card">
            <div className="card-header">
              <h3>Education</h3>
              <button className="btn-add" onClick={() => { setEducationForm({}); setIsAddingEducation(true); }}>+ Add Education</button>
            </div>
            {education.length > 0 ? (
              <div className="timeline-modern">
                {education.map((edu) => (
                  <div key={edu.education_id} className="timeline-modern-item">
                    <div className="timeline-dot"></div>
                    <div className="timeline-content-modern">
                      <div className="timeline-header-modern">
                        <div>
                          <h4>{edu.institution}</h4>
                          <p className="company-name">{edu.degree}{edu.field ? ` in ${edu.field}` : ""}</p>
                          <p className="date-range">
                            {formatDate(edu.start_date)} - {formatDate(edu.end_date)}
                          </p>
                        </div>
                        <div className="timeline-actions-modern">
                          <button onClick={() => {
                            setEducationForm({
                              ...edu,
                              school: edu.institution,
                              field_of_study: edu.field || "",
                              start_date: String(edu.start_date || "").slice(0, 7),
                              end_date: String(edu.end_date || "").slice(0, 7),
                              currently_studying: !edu.end_date,
                            });
                            setEditingId(edu.education_id);
                            setIsEditingEducation(true);
                          }}>✏️</button>
                          <button onClick={() => deleteEducation(edu.education_id)}>🗑️</button>
                        </div>
                      </div>
                      {edu.description && <p className="description-text">{edu.description}</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <p>No education added yet</p>
                <button className="btn-secondary" onClick={() => { setEducationForm({}); setIsAddingEducation(true); }}>Add Your Education</button>
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Modals */}
      <Modal isOpen={isEditingBasicInfo} onClose={() => setIsEditingBasicInfo(false)} title="Edit Profile">
        <form onSubmit={updateBasicInfo} className="modal-form">
          <div className="form-group">
            <label>Headline</label>
            <input
              type="text"
              value={basicForm.headline || ""}
              onChange={(e) => setBasicForm({ ...basicForm, headline: e.target.value })}
              placeholder="e.g. Full Stack Developer"
            />
          </div>
          <div className="form-group">
            <label>Bio</label>
            <textarea
              value={basicForm.bio || ""}
              onChange={(e) => setBasicForm({ ...basicForm, bio: e.target.value })}
              rows="4"
              placeholder="Tell us about yourself..."
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Location</label>
              <input
                type="text"
                value={basicForm.location || ""}
                onChange={(e) => setBasicForm({ ...basicForm, location: e.target.value })}
                placeholder="e.g. Paris, France"
              />
            </div>
            <div className="form-group">
              <label>Phone</label>
              <input
                type="tel"
                value={basicForm.phone || ""}
                onChange={(e) => setBasicForm({ ...basicForm, phone: e.target.value })}
                placeholder="+33 6 12 34 56 78"
              />
            </div>
          </div>
          <div className="form-group">
            <label>LinkedIn URL</label>
            <input
              type="url"
              value={basicForm.linkedin || ""}
              onChange={(e) => setBasicForm({ ...basicForm, linkedin: e.target.value })}
              placeholder="https://linkedin.com/in/yourprofile"
            />
            <small style={{ color: "var(--text-light)", fontSize: "0.85rem", marginTop: "0.25rem" }}>Optional - Leave empty if you don't have one</small>
          </div>
          <div className="form-group">
            <label>GitHub URL (Optional)</label>
            <input
              type="url"
              value={basicForm.github || ""}
              onChange={(e) => setBasicForm({ ...basicForm, github: e.target.value })}
              placeholder="https://github.com/yourusername"
            />
          </div>
          <div className="form-group">
            <label>Portfolio URL (Optional)</label>
            <input
              type="url"
              value={basicForm.portfolio || ""}
              onChange={(e) => setBasicForm({ ...basicForm, portfolio: e.target.value })}
              placeholder="https://yourportfolio.com"
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsEditingBasicInfo(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? "Saving..." : "Save Changes"}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={isAddingEducation} onClose={() => setIsAddingEducation(false)} title="Add Education">
        <form onSubmit={addEducation} className="modal-form">
          <div className="form-group">
            <label>School / University</label>
            <input
              type="text"
              value={educationForm.school || ""}
              onChange={(e) => setEducationForm({ ...educationForm, school: e.target.value })}
              required
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Degree</label>
              <input
                type="text"
                value={educationForm.degree || ""}
                onChange={(e) => setEducationForm({ ...educationForm, degree: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>Field of Study</label>
              <input
                type="text"
                value={educationForm.field_of_study || ""}
                onChange={(e) => setEducationForm({ ...educationForm, field_of_study: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Start Date</label>
              <input
                type="month"
                value={educationForm.start_date || ""}
                onChange={(e) => setEducationForm({ ...educationForm, start_date: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>End Date</label>
              <input
                type="month"
                value={educationForm.end_date || ""}
                onChange={(e) => setEducationForm({ ...educationForm, end_date: e.target.value })}
                disabled={educationForm.currently_studying}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={educationForm.currently_studying || false}
                onChange={(e) => setEducationForm({ ...educationForm, currently_studying: e.target.checked, end_date: e.target.checked ? null : educationForm.end_date })}
              />
              Currently studying here
            </label>
          </div>
          <div className="form-group">
            <label>Description (optional)</label>
            <textarea
              value={educationForm.description || ""}
              onChange={(e) => setEducationForm({ ...educationForm, description: e.target.value })}
              rows="3"
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsAddingEducation(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Add Education</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={isEditingEducation} onClose={() => setIsEditingEducation(false)} title="Edit Education">
        <form onSubmit={updateEducation} className="modal-form">
          <div className="form-group">
            <label>School / University</label>
            <input
              type="text"
              value={educationForm.school || ""}
              onChange={(e) => setEducationForm({ ...educationForm, school: e.target.value })}
              required
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Degree</label>
              <input
                type="text"
                value={educationForm.degree || ""}
                onChange={(e) => setEducationForm({ ...educationForm, degree: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>Field of Study</label>
              <input
                type="text"
                value={educationForm.field_of_study || ""}
                onChange={(e) => setEducationForm({ ...educationForm, field_of_study: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Start Date</label>
              <input
                type="month"
                value={educationForm.start_date || ""}
                onChange={(e) => setEducationForm({ ...educationForm, start_date: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>End Date</label>
              <input
                type="month"
                value={educationForm.end_date || ""}
                onChange={(e) => setEducationForm({ ...educationForm, end_date: e.target.value })}
                disabled={educationForm.currently_studying}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={educationForm.currently_studying || false}
                onChange={(e) => setEducationForm({ ...educationForm, currently_studying: e.target.checked, end_date: e.target.checked ? null : educationForm.end_date })}
              />
              Currently studying here
            </label>
          </div>
          <div className="form-group">
            <label>Description (optional)</label>
            <textarea
              value={educationForm.description || ""}
              onChange={(e) => setEducationForm({ ...educationForm, description: e.target.value })}
              rows="3"
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsEditingEducation(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Save Changes</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={isAddingExperience} onClose={() => setIsAddingExperience(false)} title="Add Experience">
        <form onSubmit={addExperience} className="modal-form">
          <div className="form-group">
            <label>Position / Title</label>
            <input
              type="text"
              value={experienceForm.position || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, position: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label>Company</label>
            <input
              type="text"
              value={experienceForm.company || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, company: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label>Location (optional)</label>
            <input
              type="text"
              value={experienceForm.location || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, location: e.target.value })}
              placeholder="e.g. New York, NY"
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Start Date</label>
              <input
                type="month"
                value={experienceForm.start_date || ""}
                onChange={(e) => setExperienceForm({ ...experienceForm, start_date: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>End Date</label>
              <input
                type="month"
                value={experienceForm.end_date || ""}
                onChange={(e) => setExperienceForm({ ...experienceForm, end_date: e.target.value })}
                disabled={experienceForm.currently_working}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={experienceForm.currently_working || false}
                onChange={(e) => setExperienceForm({ ...experienceForm, currently_working: e.target.checked, end_date: e.target.checked ? null : experienceForm.end_date })}
              />
              I currently work here
            </label>
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              value={experienceForm.description || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, description: e.target.value })}
              rows="4"
              placeholder="Describe your responsibilities and achievements..."
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsAddingExperience(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Add Experience</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={isEditingExperience} onClose={() => setIsEditingExperience(false)} title="Edit Experience">
        <form onSubmit={updateExperience} className="modal-form">
          <div className="form-group">
            <label>Position / Title</label>
            <input
              type="text"
              value={experienceForm.position || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, position: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label>Company</label>
            <input
              type="text"
              value={experienceForm.company || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, company: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label>Location (optional)</label>
            <input
              type="text"
              value={experienceForm.location || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, location: e.target.value })}
              placeholder="e.g. New York, NY"
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Start Date</label>
              <input
                type="month"
                value={experienceForm.start_date || ""}
                onChange={(e) => setExperienceForm({ ...experienceForm, start_date: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>End Date</label>
              <input
                type="month"
                value={experienceForm.end_date || ""}
                onChange={(e) => setExperienceForm({ ...experienceForm, end_date: e.target.value })}
                disabled={experienceForm.currently_working}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={experienceForm.currently_working || false}
                onChange={(e) => setExperienceForm({ ...experienceForm, currently_working: e.target.checked, end_date: e.target.checked ? null : experienceForm.end_date })}
              />
              I currently work here
            </label>
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              value={experienceForm.description || ""}
              onChange={(e) => setExperienceForm({ ...experienceForm, description: e.target.value })}
              rows="4"
              placeholder="Describe your responsibilities and achievements..."
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsEditingExperience(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Save Changes</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={isAddingSkill} onClose={() => setIsAddingSkill(false)} title="Add Skill">
        <form onSubmit={addSkill} className="modal-form">
          <div className="form-group">
            <label>Skill</label>
            <select
              value={skillForm.skill_id}
              onChange={(e) => setSkillForm({ ...skillForm, skill_id: e.target.value })}
              required
            >
              <option value="">Select a skill</option>
              {availableSkills.map((skill) => (
                <option key={skill.skill_id} value={skill.skill_id}>
                  {skill.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Proficiency Level</label>
              <select
                value={skillForm.proficiency_level}
                onChange={(e) => setSkillForm({ ...skillForm, proficiency_level: e.target.value })}
                required
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
                <option value="Expert">Expert</option>
              </select>
            </div>
            <div className="form-group">
              <label>Years of Experience</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={skillForm.years_of_experience}
                onChange={(e) => setSkillForm({ ...skillForm, years_of_experience: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsAddingSkill(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Add Skill</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
