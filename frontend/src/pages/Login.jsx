import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import talentAiLogo from "../assets/talentai_logo.png";
import "../styles/auth.css";

export default function Login() {
  const { user, login } = useAuth();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to={user.role === "RECRUITER" ? "/recruiter" : "/candidate"} replace />;

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const { email, password } = Object.fromEntries(new FormData(e.target));
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-logo">
            <img src={talentAiLogo} alt="TalentAI" className="auth-logo-img" />
            <p className="tagline">Welcome back! Sign in to your account</p>
          </div>

          <div className="auth-title">
            <h2>Sign In</h2>
            <p>Access your dashboard and opportunities</p>
          </div>

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          <form className="auth-form" onSubmit={submit}>
            <div className="form-group">
              <label htmlFor="email">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                autoFocus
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
              />
            </div>

            <div style={{ textAlign: "right" }}>
              <Link
                to="/forgot-password"
                style={{ fontSize: "0.9rem", color: "var(--primary)" }}
              >
                Forgot password?
              </Link>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? "Signing in..." : "Sign In"}
              </button>
            </div>
          </form>

          <div className="form-link">
            Don't have an account?{" "}
            <Link to="/register">Create one</Link>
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
