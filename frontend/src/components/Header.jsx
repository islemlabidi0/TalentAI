import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import talentAiLogo from "../assets/talentai_logo.png";
import "./Header.css";

export default function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api("/m5/notifications");
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore transient notification polling errors
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api("/m5/notifications")
      .then((data) => {
        if (!active) return;
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  if (!user) return null;

  const dashboardLink = user.role === "RECRUITER" ? "/recruiter" : "/candidate";

  async function markRead(id, link) {
    try {
      await api(`/m5/notifications/${id}/read`, undefined, "PATCH");
      await loadNotifications();
    } catch {
      // ignore
    }
    if (link && link.startsWith("/")) {
      setBellOpen(false);
      navigate(link);
    }
  }

  async function markAllRead() {
    try {
      await api("/m5/notifications/read-all", undefined, "POST");
      await loadNotifications();
    } catch {
      // ignore
    }
  }

  return (
    <header className="app-header">
      <div className="header-container">
        <Link to={dashboardLink} className="header-logo">
          <img src={talentAiLogo} alt="TalentAI" className="header-logo-img" />
        </Link>

        <nav className="header-nav">
          <NavLink to={dashboardLink} end className="nav-link">
            Dashboard
          </NavLink>

          {user.role === "CANDIDATE" && (
            <>
              <NavLink to="/candidate/jobs" className="nav-link">
                Jobs
              </NavLink>
              <NavLink to="/candidate/cv-report" className="nav-link">
                CV Report
              </NavLink>
              <NavLink to="/notifications" className="nav-link">
                Notifications
              </NavLink>
            </>
          )}

          {user.role === "RECRUITER" && (
            <>
              <NavLink to="/recruiter/jobs" className="nav-link">
                My Jobs
              </NavLink>
              <NavLink to="/recruiter/matching" className="nav-link">
                Matching
              </NavLink>
              <NavLink to="/recruiter/talent-pool" className="nav-link">
                Talent Pool
              </NavLink>
            </>
          )}

          <NavLink to="/settings" className="nav-link">
            Settings
          </NavLink>
        </nav>

        <div className="header-user">
          <div className="header-bell-wrap">
            <button
              type="button"
              className="header-bell-btn"
              aria-label="Notifications"
              onClick={() => {
                const next = !bellOpen;
                setBellOpen(next);
                if (next) loadNotifications();
              }}
            >
              🔔
              {unreadCount > 0 && <span className="header-bell-badge">{unreadCount}</span>}
            </button>

            {bellOpen && (
              <div className="header-bell-popover">
                <div className="header-bell-head">
                  <strong>Notifications ({unreadCount})</strong>
                  <button type="button" className="header-bell-markall" onClick={markAllRead}>
                    Mark all read
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <div className="header-bell-empty">No notifications yet.</div>
                ) : (
                  notifications.slice(0, 10).map((n) => (
                    <div
                      key={n.notification_id}
                      className={`header-bell-item ${n.is_read ? "" : "unread"}`}
                      onClick={() => markRead(n.notification_id, n.link)}
                    >
                      <div className="header-bell-title">{n.title || n.event_type || "Notification"}</div>
                      <div className="header-bell-msg">{n.message}</div>
                      <div className="header-bell-time">{new Date(n.created_at).toLocaleString()}</div>
                    </div>
                  ))
                )}
                <div className="header-bell-foot">
                  <Link to="/notifications" onClick={() => setBellOpen(false)}>
                    View all notifications →
                  </Link>
                </div>
              </div>
            )}
          </div>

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
