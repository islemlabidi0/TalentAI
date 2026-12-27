import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import "./Header.css";

export default function Header() {
  const { user, logout } = useAuth();

  if (!user) return null;

  const dashboardLink = user.role === "RECRUITER" ? "/recruiter" : "/candidate";

  return (
    <header className="app-header">
      <div className="header-container">
        <Link to={dashboardLink} className="header-logo">
          <h1>🎯 TalentAI</h1>
        </Link>

        <nav className="header-nav">
          <Link to={dashboardLink} className="nav-link">
            Dashboard
          </Link>
          
          {user.role === "CANDIDATE" && (
            <>
              <Link to="/candidate/jobs" className="nav-link">
                Browse Jobs
              </Link>
              <Link to="/candidate/applications" className="nav-link">
                My Applications
              </Link>
            </>
          )}
          
          {user.role === "RECRUITER" && (
            <>
              <Link to="/recruiter/jobs" className="nav-link">
                My Jobs
              </Link>
              <Link to="/recruiter/candidates" className="nav-link">
                Candidates
              </Link>
            </>
          )}
        </nav>

        <div className="header-user">
          <div className="user-info">
            <div className="user-avatar">
              {user.fullName.charAt(0).toUpperCase()}
            </div>
            <div className="user-details">
              <span className="user-name">{user.fullName}</span>
              <span className="user-role">{user.role.toLowerCase()}</span>
            </div>
          </div>
          <button onClick={logout} className="btn-logout">
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
