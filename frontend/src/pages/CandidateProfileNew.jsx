import { useEffect, useState } from "react";
import { api, uploadFile } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import Header from "../components/Header";
import Modal from "../components/Modal";
import CVUpload from "../components/CVUpload";
import "../styles/profile.css";

export default function CandidateProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState({});
  const [education, setEducation] = useState([]);
  const [experience, setExperience] = useState([]);
  const [skills, setSkills] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessageText] = useState("");
  const [messageType, setMessageType] = useState("");
  const setMessage = (text, type = "error") => {
    setMessageText(text);
    setMessageType(type);
    
    // Auto-dismiss success messages after 4 seconds
    if (type === "success") {
      setTimeout(() => {
        setMessageText("");
        setMessageType("");
      }, 4000);
    }
  };

  // Modal states
  const [isEditingBasicInfo, setIsEditingBasicInfo] = useState(false);
  const [isUploadingCV, setIsUploadingCV] = useState(false);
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
    try {
      const updatedProfile = await api("/me/profile", basicForm, "PUT");
      setProfile(updatedProfile);
      setBasicForm(updatedProfile);
      setMessage("Profile updated successfully!", "success");
      setIsEditingBasicInfo(false);
    } catch (error) {
      setMessage(error.message);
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
      setIsAddingEducation(false);
      setEducationForm({});
    } catch (error) {
      setMessage(error.message);
    }
  };

  const updateEducation = async (e) => {
    e.preventDefault();
    try {
      console.log('=== EDUCATION UPDATE DEBUG ===');
      console.log('Raw form data:', educationForm);
      console.log('Start date from form:', educationForm.start_date);
      console.log('End date from form:', educationForm.end_date);
      
      // Don't add -01, the backend expects YYYY-MM-DD but we should send the first day
      const startDate = educationForm.start_date ? `${educationForm.start_date}-01` : undefined;
      const endDate = educationForm.currently_studying || !educationForm.end_date
        ? null
        : `${educationForm.end_date}-01`;
      
      console.log('Converted start date:', startDate);
      console.log('Converted end date:', endDate);
      
      const bodyToSend = {
        institution: educationForm.school,
        degree: educationForm.degree,
        field: educationForm.field_of_study,
        startDate: startDate,
        endDate: endDate,
        description: educationForm.description,
      };
      
      console.log('Body to send to API:', bodyToSend);
      
      const updated = await api(`/me/profile/education/${editingId}`, bodyToSend, "PUT");
      
      console.log('Response from API:', updated);
      console.log('Response start_date:', updated.start_date);
      console.log('Response end_date:', updated.end_date);
      
      setEducation((items) => items.map((item) => item.education_id === editingId ? updated : item));
      setIsEditingEducation(false);
      setEducationForm({});
      setEditingId(null);
      setMessage("Education updated successfully!", "success");
    } catch (error) {
      console.error('Update education error:', error);
      setMessage(error.message);
    }
  };

  const deleteEducation = async (id) => {
    try {
      await api(`/me/profile/education/${id}`, undefined, "DELETE");
      setEducation((items) => items.filter((item) => item.education_id !== id));
    } catch (error) {
      setMessage(error.message);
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
      setIsAddingExperience(false);
      setExperienceForm({});
    } catch (error) {
      setMessage(error.message);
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
      setIsEditingExperience(false);
      setExperienceForm({});
      setEditingId(null);
    } catch (error) {
      setMessage(error.message);
    }
  };

  const deleteExperience = async (id) => {
    try {
      await api(`/me/profile/experience/${id}`, undefined, "DELETE");
      setExperience((items) => items.filter((item) => item.experience_id !== id));
    } catch (error) {
      setMessage(error.message);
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
      setIsAddingSkill(false);
      setSkillForm({ skill_id: "", proficiency_level: "INTERMEDIATE", years_of_experience: 1 });
    } catch (error) {
      setMessage(error.message);
    }
  };

  const removeSkill = async (skillId) => {
    try {
      await api(`/me/profile/skills/${skillId}`, undefined, "DELETE");
      setSkills((items) => items.filter((item) => item.skill_id !== skillId));
    } catch (error) {
      setMessage(error.message);
    }
  };

  const handleCVParsed = async (parsedData) => {
    console.log('Received parsed CV data:', parsedData);
    
    setMessage("✓ CV uploaded! Importing your data...", "success");
    let skillsAdded = 0;
    let experienceImportFailures = 0;
    let educationImportFailures = 0;
    let profileImportFailure = false;
    
    try {
      // Import skills first so unrelated profile validation cannot block them.
      if (parsedData.skills && parsedData.skills.length > 0) {
        console.log('Adding skills:', parsedData.skills);
        const importResult = await api("/me/profile/skills/import", {
          skillNames: parsedData.skills,
        });
        skillsAdded = importResult.addedCount;
        const updatedSkills = await api("/me/profile/skills");
        setSkills(updatedSkills);
        const updatedAvailableSkills = await api("/skills");
        setAvailableSkills(updatedAvailableSkills);
      }

      // 3. Add experience if any was extracted
      if (parsedData.experience && parsedData.experience.length > 0) {
        console.log('Adding experience:', parsedData.experience);
        const existingExperience = await api("/me/profile/experience");
        const normalize = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
        const sameExperience = (left, right) =>
          normalize(left.position) === normalize(right.position) &&
          normalize(left.company) === normalize(right.company);

        for (const oldEntry of existingExperience) {
          const replacedByCV = parsedData.experience.some(exp => sameExperience(oldEntry, exp));
          if (String(oldEntry.start_date).slice(0, 10) === "2024-01-01" && !replacedByCV) {
            await api(`/me/profile/experience/${oldEntry.experience_id}`, undefined, "DELETE");
          }
        }

        for (const exp of parsedData.experience) {
          if (exp.position && exp.company && exp.startDate) {
            try {
              const body = {
                position: exp.position,
                company: exp.company,
                location: exp.location || "",
                startDate: exp.startDate,
                endDate: exp.endDate || null,
                isCurrent: Boolean(exp.isCurrent),
                description: exp.description || ""
              };
              const existing = existingExperience.find(item =>
                sameExperience(item, exp)
              );
              if (existing) {
                await api(`/me/profile/experience/${existing.experience_id}`, body, "PUT");
              } else {
                await api("/me/profile/experience", body);
              }
            } catch (err) {
              console.error('Error adding CV experience:', err);
              experienceImportFailures++;
            }
          }
        }
        // Reload experience
        const updatedExperience = await api("/me/profile/experience");
        setExperience(updatedExperience);
      }
      
      // 4. Add education if any was extracted
      if (parsedData.education && parsedData.education.length > 0) {
        console.log('Adding education:', parsedData.education);
        const existingEducation = await api("/me/profile/education");
        const normalize = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
        const sameEducation = (left, right) =>
          normalize(left.degree) === normalize(right.degree) &&
          normalize(left.institution) === normalize(right.institution);

        // These dates were hard-coded by the previous CV importer, not parsed from the CV.
        for (const oldEntry of existingEducation) {
          const wasImportedWithPlaceholderDates =
            String(oldEntry.start_date).slice(0, 10) === "2020-09-01" &&
            String(oldEntry.end_date).slice(0, 10) === "2024-06-01";
          const replacedByCV = parsedData.education.some(edu => sameEducation(oldEntry, edu));
          if (wasImportedWithPlaceholderDates && !replacedByCV) {
            await api(`/me/profile/education/${oldEntry.education_id}`, undefined, "DELETE");
          }
        }

        for (const edu of parsedData.education) {
          if (edu.degree && edu.institution) {
            try {
              // Use dates from CV if available, otherwise leave undefined
              const body = {
                institution: edu.institution,
                degree: edu.degree,
                field: edu.field || "",
                startDate: edu.startDate || undefined,
                endDate: edu.endDate || undefined,
                description: edu.description || ""
              };
              
              console.log('Sending education to API:', body);
              
              const existing = existingEducation.find(item =>
                sameEducation(item, edu)
              );
              if (existing) {
                await api(`/me/profile/education/${existing.education_id}`, body, "PUT");
              } else {
                await api("/me/profile/education", body);
              }
            } catch (err) {
              console.error('Error adding CV education:', err, err.response?.data);
              educationImportFailures++;
            }
          } else {
            console.log('Skipping incomplete education:', edu);
          }
        }
        // Reload education
        const updatedEducation = await api("/me/profile/education");
        setEducation(updatedEducation);
      }

      // Basic profile validation must not prevent importing experience or education.
      const updatedBasicForm = {
        phone: parsedData.phone || profile.phone || "",
        location: parsedData.location || profile.location || "",
        headline: parsedData.headline || profile.headline || "",
        bio: parsedData.bio || profile.bio || "",
        linkedin: parsedData.linkedin || profile.linkedin || "",
        github: parsedData.github || profile.github || "",
        portfolio: parsedData.portfolio || profile.portfolio || "",
      };
      
      console.log('Parsed CV data - headline:', parsedData.headline);
      console.log('Current profile headline:', profile.headline);
      console.log('Updating profile with:', updatedBasicForm);
      
      try {
        const updatedProfile = await api("/me/profile", updatedBasicForm, "PUT");
        setProfile(updatedProfile);
        setBasicForm(updatedProfile);
        console.log('Profile updated successfully:', updatedProfile);
        console.log('Updated profile headline:', updatedProfile.headline);
      } catch (error) {
        console.error("Error importing CV profile details:", error, error.response?.data);
        profileImportFailure = true;
      }
      
      let successMsg = "✓ Profile imported successfully! ";
      if (parsedData.skills && parsedData.skills.length > 0) {
        successMsg += `Added ${skillsAdded} skills from your CV. `;
      } else {
        successMsg += "No skills could be detected; check that the CV contains selectable text and a skills section. ";
      }
      if (parsedData.experience && parsedData.experience.length > 0) {
        successMsg += `Added ${parsedData.experience.length} work experiences. `;
      }
      if (parsedData.education && parsedData.education.length > 0) {
        successMsg += `Added ${parsedData.education.length} education entries. `;
      }
      if (experienceImportFailures > 0 || educationImportFailures > 0) {
        successMsg += `Some entries could not be saved (${experienceImportFailures} experience, ${educationImportFailures} education). `;
      }
      if (profileImportFailure) {
        successMsg += "Some basic profile details could not be saved. ";
      }
      successMsg += "Please review and update dates and details as needed.";
      
      setMessage(
        successMsg,
        parsedData.skills && parsedData.skills.length > 0 &&
          experienceImportFailures === 0 && educationImportFailures === 0 &&
          !profileImportFailure ? "success" : "error"
      );
      
    } catch (error) {
      console.error('Error importing CV data:', error);
      setMessage(`CV uploaded, but some profile data couldn't be imported: ${error.message}`, "error");
    }
    
    setTimeout(() => setMessageText(""), 10000);
  };

  const handleCVUpload = async (file) => {
    return await uploadFile('/me/cv/upload', file);
  };

  if (loading) return <div className="loading">Loading your profile...</div>;

  const fullName = user?.fullName || "Candidate";
  const initials = fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const formatDate = (value) => {
    if (!value) return "Present";
    // Don't use Date object at all - just parse the string directly
    const dateStr = String(value).slice(0, 10); // YYYY-MM-DD
    const [year, month, day] = dateStr.split('-');
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${monthNames[parseInt(month) - 1]} ${year}`;
  };

  return (
    <>
      <Header />
      <div className="profile-wrapper">
        {message && (
          <div className={`message ${messageType === "success" ? "success-message" : "error-message"}`}>
            {message}
          </div>
        )}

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
          
          <button 
            className="btn-upload-cv"
            onClick={() => setIsUploadingCV(true)}
          >
            📄 Upload CV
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
                              start_date: exp.start_date ? String(exp.start_date).slice(0, 7) : "",
                              end_date: exp.end_date ? String(exp.end_date).slice(0, 7) : "",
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
                            console.log('=== OPENING EDIT EDUCATION ===');
                            console.log('Raw education object:', edu);
                            console.log('Database start_date (raw):', edu.start_date);
                            console.log('Database end_date (raw):', edu.end_date);
                            console.log('Type of start_date:', typeof edu.start_date);
                            console.log('Type of end_date:', typeof edu.end_date);
                            
                            // Handle both Date objects and strings
                            let startDateValue = "";
                            let endDateValue = "";
                            
                            if (edu.start_date) {
                              if (edu.start_date instanceof Date) {
                                // If it's a Date object, format it properly
                                const year = edu.start_date.getFullYear();
                                const month = String(edu.start_date.getMonth() + 1).padStart(2, '0');
                                startDateValue = `${year}-${month}`;
                              } else {
                                // If it's a string, just slice it
                                startDateValue = String(edu.start_date).slice(0, 7);
                              }
                            }
                            
                            if (edu.end_date) {
                              if (edu.end_date instanceof Date) {
                                // If it's a Date object, format it properly
                                const year = edu.end_date.getFullYear();
                                const month = String(edu.end_date.getMonth() + 1).padStart(2, '0');
                                endDateValue = `${year}-${month}`;
                              } else {
                                // If it's a string, just slice it
                                endDateValue = String(edu.end_date).slice(0, 7);
                              }
                            }
                            
                            console.log('Extracted start_date for form:', startDateValue);
                            console.log('Extracted end_date for form:', endDateValue);
                            
                            setEducationForm({
                              ...edu,
                              school: edu.institution,
                              field_of_study: edu.field || "",
                              start_date: startDateValue,
                              end_date: endDateValue,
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
          </div>
          <div className="form-group">
            <label>GitHub URL</label>
            <input
              type="url"
              value={basicForm.github || ""}
              onChange={(e) => setBasicForm({ ...basicForm, github: e.target.value })}
              placeholder="https://github.com/yourusername"
            />
          </div>
          <div className="form-group">
            <label>Portfolio URL</label>
            <input
              type="url"
              value={basicForm.portfolio || ""}
              onChange={(e) => setBasicForm({ ...basicForm, portfolio: e.target.value })}
              placeholder="https://yourportfolio.com"
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsEditingBasicInfo(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Save Changes</button>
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
              value={skillForm.skill_id || ""}
              onChange={(e) => setSkillForm({ ...skillForm, skill_id: e.target.value })}
              required
            >
              <option value="">Select a skill...</option>
              {availableSkills.map((skill) => (
                <option key={skill.skill_id} value={skill.skill_id}>
                  {skill.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Proficiency Level</label>
            <select
              value={skillForm.proficiency_level}
              onChange={(e) => setSkillForm({ ...skillForm, proficiency_level: e.target.value })}
            >
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
              <option value="EXPERT">Expert</option>
            </select>
          </div>
          <div className="form-group">
            <label>Years of Experience</label>
            <input
              type="number"
              min="0"
              max="50"
              value={skillForm.years_of_experience}
              onChange={(e) => setSkillForm({ ...skillForm, years_of_experience: parseInt(e.target.value) })}
              required
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsAddingSkill(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Add Skill</button>
          </div>
        </form>
      </Modal>

      {/* CV Upload Modal */}
      <Modal isOpen={isUploadingCV} onClose={() => setIsUploadingCV(false)} title="Upload Your CV">
        <CVUpload 
          onCVParsed={handleCVParsed}
          onClose={() => setIsUploadingCV(false)}
          uploadFunction={handleCVUpload}
        />
      </Modal>
    </>
  );
}
