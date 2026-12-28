import { useEffect, useState } from "react";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import Header from "../components/Header";
import Modal from "../components/Modal";
import "../styles/profile.css";

export default function RecruiterProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [formData, setFormData] = useState({});
  const [jobsStats, setJobsStats] = useState({ active: 0, total: 0, applications: 0 });

  useEffect(() => {
    let active = true;
    Promise.all([api("/me/profile"), api("/recruiter/jobs")])
      .then(([data, jobs]) => {
        if (!active) return;
        setProfile(data);
        setFormData({
          companyName: data.company_name || "",
          position: data.position || "",
          website: data.website || "",
        });
        setJobsStats({
          active: jobs.filter((j) => j.status === "PUBLISHED").length,
          total: jobs.length,
          applications: jobs.reduce((sum, j) => sum + Number(j.applications_count || 0), 0),
        });
      })
      .catch((err) => {
        console.error("Error loading profile:", err);
        if (active) setMessage("Error loading profile");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleProfileUpdate(e) {
    e.preventDefault();
    setSaving(true);
    
    try {
      // Send the data - keep empty strings as is for now
      const dataToSend = {
        companyName: formData.companyName,
        position: formData.position,
        website: formData.website,
      };
      
      console.log("Sending data:", dataToSend);
      
      const updatedProfile = await api("/me/profile", dataToSend, "PUT");
      setProfile(updatedProfile);
      setFormData({
        companyName: updatedProfile.company_name || "",
        position: updatedProfile.position || "",
        website: updatedProfile.website || "",
      });
      setMessageType("success");
      setMessage("✓ Profile updated successfully!");
      setIsEditingProfile(false);
      
      // Auto-dismiss after 4 seconds
      setTimeout(() => setMessage(""), 4000);
    } catch (err) {
      console.error("Update error:", err);
      const errorMsg = err.message || "Failed to update profile";
      setMessageType("error");
      setMessage(errorMsg);
      
      // Auto-dismiss errors after 5 seconds
      setTimeout(() => setMessage(""), 5000);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading">Loading your profile...</div>;

  const fullName = user?.fullName || "Recruiter";
  const initials = fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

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
            {profile?.position && <p className="sidebar-headline">{profile.position}</p>}
          </div>

          <div className="sidebar-info">
            {profile?.company_name && (
              <div className="sidebar-item">
                <span className="icon">🏢</span>
                <span>{profile.company_name}</span>
              </div>
            )}
            {user?.email && (
              <div className="sidebar-item">
                <span className="icon">✉️</span>
                <span>{user.email}</span>
              </div>
            )}
            {profile?.website && (
              <div className="sidebar-item">
                <span className="icon">🌐</span>
                <a href={profile.website} target="_blank" rel="noopener noreferrer" style={{color: "var(--primary)", textDecoration: "none"}}>
                  Visit Website
                </a>
              </div>
            )}
          </div>

          <button className="btn-edit-sidebar" onClick={() => setIsEditingProfile(true)}>
            Edit Profile
          </button>
        </aside>

        {/* Main Content */}
        <main className="profile-main">
          {/* Company Information Card */}
          <section className="profile-card">
            <h3>Company Information</h3>
            <div className="profile-display">
              <div style={{ marginBottom: "1.5rem" }}>
                <strong style={{ color: "var(--text-light)", fontSize: "0.9rem" }}>Company Name</strong>
                <p style={{ margin: "0.25rem 0 0", fontSize: "1.1rem", color: "var(--text-heading)" }}>
                  {profile.company_name || "Not set"}
                </p>
              </div>
              <div style={{ marginBottom: "1.5rem" }}>
                <strong style={{ color: "var(--text-light)", fontSize: "0.9rem" }}>Your Position</strong>
                <p style={{ margin: "0.25rem 0 0", fontSize: "1.1rem", color: "var(--text-heading)" }}>
                  {profile.position || "Not set"}
                </p>
              </div>
              <div>
                <strong style={{ color: "var(--text-light)", fontSize: "0.9rem" }}>Company Website</strong>
                <p style={{ margin: "0.25rem 0 0", fontSize: "1.1rem", color: "var(--text-heading)" }}>
                  {profile.website ? (
                    <a href={profile.website} target="_blank" rel="noopener noreferrer" style={{color: "var(--primary)", textDecoration: "none"}}>
                      {profile.website}
                    </a>
                  ) : "Not set"}
                </p>
              </div>
            </div>
          </section>

          {/* Quick Stats */}
          <section className="profile-card">
            <h3>Quick Stats</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "1.5rem", marginTop: "1.5rem" }}>
              <div style={{ textAlign: "center", padding: "1.5rem", background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)", borderRadius: "16px", color: "white" }}>
                <h3 style={{ margin: "0 0 0.5rem", fontSize: "2.5rem", fontWeight: "700" }}>{jobsStats.active}</h3>
                <p style={{ margin: "0", fontSize: "0.95rem", opacity: "0.9" }}>Active Jobs</p>
              </div>
              <div style={{ textAlign: "center", padding: "1.5rem", background: "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)", borderRadius: "16px", color: "white" }}>
                <h3 style={{ margin: "0 0 0.5rem", fontSize: "2.5rem", fontWeight: "700" }}>{jobsStats.total}</h3>
                <p style={{ margin: "0", fontSize: "0.95rem", opacity: "0.9" }}>Total Jobs</p>
              </div>
              <div style={{ textAlign: "center", padding: "1.5rem", background: "linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)", borderRadius: "16px", color: "white" }}>
                <h3 style={{ margin: "0 0 0.5rem", fontSize: "2.5rem", fontWeight: "700" }}>{jobsStats.applications}</h3>
                <p style={{ margin: "0", fontSize: "0.95rem", opacity: "0.9" }}>Applications</p>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Edit Profile Modal */}
      <Modal isOpen={isEditingProfile} onClose={() => setIsEditingProfile(false)} title="Edit Profile">
        <form onSubmit={handleProfileUpdate} className="modal-form">
          <div className="form-group">
            <label>Company Name *</label>
            <input
              type="text"
              value={formData.companyName}
              onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
              required
              placeholder="Acme Inc."
            />
          </div>

          <div className="form-group">
            <label>Your Position (Optional)</label>
            <input
              type="text"
              value={formData.position}
              onChange={(e) => setFormData({ ...formData, position: e.target.value })}
              placeholder="HR Manager"
            />
          </div>

          <div className="form-group">
            <label>Company Website (Optional)</label>
            <input
              type="url"
              value={formData.website}
              onChange={(e) => setFormData({ ...formData, website: e.target.value })}
              placeholder="https://company.com"
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={() => setIsEditingProfile(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
