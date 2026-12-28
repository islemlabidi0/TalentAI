import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../auth/api";
import talentAiLogo from "../assets/talentai_logo.png";
import "../styles/auth.css";

export default function Register() {
  const [role, setRole] = useState("CANDIDATE");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const formData = Object.fromEntries(new FormData(e.target));
      formData.role = role; // Ensure role is included
      const data = await api("/auth/register", formData);
      setMessage(data.message);
      setMessageType("success");
      e.target.reset();
    } catch (err) {
      setMessage(err.message);
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-logo">
            <img src={talentAiLogo} alt="TalentAI" className="auth-logo-img" />
            <p className="tagline">AI-Powered Recruitment Platform</p>
          </div>

          <div className="auth-title">
            <h2>Create Your Account</h2>
            <p>Join TalentAI and find your perfect match</p>
          </div>

          {message && (
            <div className={messageType === "success" ? "success-message" : "error-message"}>
              {message}
            </div>
          )}

          <form className="auth-form" onSubmit={submit}>
            <div className="role-selector">
              <div className="role-option">
                <input
                  type="radio"
                  id="candidate"
                  name="role"
                  value="CANDIDATE"
                  checked={role === "CANDIDATE"}
                  onChange={(e) => setRole(e.target.value)}
                />
                <label htmlFor="candidate">
                  <span className="icon">👤</span>
                  <span className="role-name">Candidate</span>
                  <span className="role-desc">Looking for opportunities</span>
                </label>
              </div>

              <div className="role-option">
                <input
                  type="radio"
                  id="recruiter"
                  name="role"
                  value="RECRUITER"
                  checked={role === "RECRUITER"}
                  onChange={(e) => setRole(e.target.value)}
                />
                <label htmlFor="recruiter">
                  <span className="icon">💼</span>
                  <span className="role-name">Recruiter</span>
                  <span className="role-desc">Hiring talented people</span>
                </label>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="fullName">Full Name</label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                placeholder="Ahmed Ben Ali"
                required
                minLength={2}
                maxLength={150}
              />
            </div>

            {role === "RECRUITER" && (
              <div className="form-group">
                <label htmlFor="companyName">Company Name</label>
                <input
                  id="companyName"
                  name="companyName"
                  type="text"
                  placeholder="Your Company"
                  required
                  maxLength={150}
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="email">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                maxLength={255}
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                required
                minLength={8}
                maxLength={72}
              />
              <small style={{ color: "var(--text-light)", fontSize: "0.85rem" }}>
                Minimum 8 characters
              </small>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? "Creating Account..." : "Create Account"}
              </button>
            </div>
          </form>

          <div className="form-link">
            Already have an account?{" "}
            <Link to="/login">Sign in</Link>
          </div>
        </div>
      </div>

      {loading && (
        <div className="auth-loading">
          <div className="spinner"></div>
        </div>
      )}
    </div>
  );
}
