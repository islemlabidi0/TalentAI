import { useCallback, useEffect, useState } from "react";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/jobs.css";
import "./m5.css";

function fmtDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export default function M5NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [message, setMessage] = useState({ text: "", type: "success" });

  const load = useCallback(async () => {
    try {
      const data = await api("/m5/notifications");
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      setMessage({ text: err.message, type: "error" });
    }
  }, []);

  useEffect(() => {
    let active = true;
    api("/m5/notifications")
      .then((data) => {
        if (!active) return;
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      })
      .catch((err) => {
        if (active) setMessage({ text: err.message, type: "error" });
      });
    return () => { active = false; };
  }, []);

  async function markRead(id) {
    await api(`/m5/notifications/${id}/read`, undefined, "PATCH");
    await load();
  }

  async function markAllRead() {
    await api("/m5/notifications/read-all", undefined, "POST");
    await load();
    setMessage({ text: "All notifications marked as read.", type: "success" });
    setTimeout(() => setMessage({ text: "", type: "success" }), 3000);
  }

  return (
    <>
      <Header />
      <main className="jobs-page">
        <div className="jobs-header">
          <div>
            <h1>Notifications ({unreadCount} unread)</h1>
            <p>Application updates, matching evaluations, and recruiter alerts</p>
          </div>
          {notifications.length > 0 && (
            <button type="button" className="btn-outline btn-sm" onClick={markAllRead}>
              Mark all as read
            </button>
          )}
        </div>

        {message.text && (
          <div className={`alert ${message.type === "error" ? "alert-error" : "alert-success"}`}>
            {message.text}
          </div>
        )}

        <div className="m5-card">
          {notifications.length === 0 ? (
            <div className="jobs-empty">
              <h3>No notifications yet</h3>
              <p>You will see alerts here when applications are evaluated or statuses change.</p>
            </div>
          ) : (
            notifications.map((n) => (
              <div key={n.notification_id} className={`m5-notif-item ${n.is_read ? "" : "unread"}`}>
                <div>
                  <strong>{n.title || n.event_type || "Notification"}</strong>
                  <div>{n.message}</div>
                  <div className="text-muted" style={{ fontSize: "0.82rem" }}>{fmtDate(n.created_at)}</div>
                </div>
                {!n.is_read && (
                  <button type="button" className="btn-primary btn-sm" onClick={() => markRead(n.notification_id)}>
                    Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </main>
    </>
  );
}
