import { useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { api } from "../auth/api";
import talentAiLogo from "../assets/talentai_logo.png";
import "../styles/auth.css";

function ActionForm({ title, description, path, button, children, extra, successRedirect }) {
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const body = { ...Object.fromEntries(new FormData(e.target)), ...extra };
      const response = await api(path, body);
      setMessage(response.message);
      setMessageType("success");
      
      // Redirect after success if specified
      if (successRedirect) {
        setTimeout(() => navigate(successRedirect), 2000);
      }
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
          </div>

          <div className="auth-title">
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>

          {message && (
            <div className={messageType === "success" ? "success-message" : "error-message"}>
              {message}
            </div>
          )}

          <form className="auth-form" onSubmit={submit}>
            {children}
            
            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? "Processing..." : button}
              </button>
            </div>
          </form>

          <div className="form-link">
            <Link to="/login">← Back to Sign In</Link>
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

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token");
  
  return (
    <ActionForm 
      title="Verify Your Email" 
      description="Click the button below to verify your email address"
      path="/auth/verify-email" 
      button="Verify Email Address"
      extra={{ token }}
      successRedirect="/login"
    >
      {!token && (
        <div className="error-message">
          No verification token found. Please check your email link.
        </div>
      )}
    </ActionForm>
  );
}

export function ForgotPassword() {
  return (
    <ActionForm 
      title="Forgot Password?" 
      description="Enter your email and we'll send you a reset link"
      path="/auth/forgot-password" 
      button="Send Reset Link"
    >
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
    </ActionForm>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token");
  
  return (
    <ActionForm 
      title="Reset Password" 
      description="Enter your new password below"
      path="/auth/reset-password" 
      button="Reset Password"
      extra={{ token }}
      successRedirect="/login"
    >
      {!token && (
        <div className="error-message">
          No reset token found. Please check your email link.
        </div>
      )}
      
      <div className="form-group">
        <label htmlFor="password">New Password</label>
        <input 
          id="password"
          name="password" 
          type="password" 
          placeholder="••••••••" 
          required 
          minLength={8}
          maxLength={72}
          autoFocus
        />
        <small style={{ color: "var(--text-light)", fontSize: "0.85rem" }}>
          Minimum 8 characters, maximum 72 characters
        </small>
      </div>
    </ActionForm>
  );
}
