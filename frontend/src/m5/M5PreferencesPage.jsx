import { useEffect, useState } from "react";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/jobs.css";
import "./m5.css";

export default function M5PreferencesPage() {
  const [prefs, setPrefs] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "success" });

  useEffect(() => {
    api("/m5/preferences")
      .then(setPrefs)
      .catch((err) => setMessage({ text: err.message, type: "error" }));
  }, []);

  async function save() {
    setSaving(true);
    try {
      const updated = await api("/m5/preferences", {
        in_app_enabled: Boolean(prefs.in_app_enabled),
        email_enabled: Boolean(prefs.email_enabled),
        events_new_application: Boolean(prefs.events_new_application),
        events_evaluation_ready: Boolean(prefs.events_evaluation_ready),
        events_status_change: Boolean(prefs.events_status_change),
      }, "PUT");
      setPrefs(updated);
      setMessage({ text: "Notification preferences saved.", type: "success" });
      setTimeout(() => setMessage({ text: "", type: "success" }), 4000);
    } catch (err) {
      setMessage({ text: err.message, type: "error" });
    } finally {
      setSaving(false);
    }
  }

  const items = [
    { key: "in_app_enabled", title: "In-app notifications", desc: "Show alerts inside the TalentAI notification bell." },
    { key: "email_enabled", title: "Email notifications", desc: "Send emails (or console previews in development mode)." },
    { key: "events_new_application", title: "New application events", desc: "Notify recruiters when a candidate applies." },
    { key: "events_evaluation_ready", title: "Evaluation ready events", desc: "Notify recruiters when automatic matching finishes." },
    { key: "events_status_change", title: "Application status changes", desc: "Notify candidates whenever their application status changes." },
  ];

  return (
    <>
      <Header />
      <main className="jobs-page">
        <div className="jobs-header">
          <div>
            <h1>Notification Settings</h1>
            <p>Choose how and when TalentAI notifies you</p>
          </div>
        </div>

        {message.text && (
          <div className={`alert ${message.type === "error" ? "alert-error" : "alert-success"}`}>
            {message.text}
          </div>
        )}

        <div className="m5-card" style={{ maxWidth: 720 }}>
          {!prefs ? (
            <p className="text-muted">Loading preferences...</p>
          ) : (
            <>
              {items.map((item) => (
                <div className="m5-toggle-row" key={item.key}>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="text-muted" style={{ fontSize: "0.88rem" }}>{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[item.key])}
                    onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.checked })}
                    style={{ width: 20, height: 20, cursor: "pointer" }}
                  />
                </div>
              ))}
              <div className="mt-3">
                <button type="button" className="btn-primary" disabled={saving} onClick={save}>
                  {saving ? "Saving..." : "Save Preferences"}
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </>
  );
}
