import { useCallback, useEffect, useState } from "react";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/jobs.css";
import "./m5.css";

function fmtDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export default function M5TalentPoolPage() {
  const [pool, setPool] = useState([]);
  const [message, setMessage] = useState({ text: "", type: "success" });

  const notify = useCallback((text, type = "success") => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "success" }), 4000);
  }, []);

  const load = useCallback(async () => {
    try {
      setPool(await api("/m5/talent-pool"));
    } catch (err) {
      notify(err.message, "error");
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    api("/m5/talent-pool")
      .then((data) => { if (active) setPool(data); })
      .catch((err) => { if (active) notify(err.message, "error"); });
    return () => { active = false; };
  }, [notify]);

  async function remove(candidateId) {
    try {
      await api(`/m5/talent-pool/${candidateId}`, undefined, "DELETE");
      await load();
      notify("Removed from talent pool.");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <>
      <Header />
      <main className="jobs-page">
        <div className="jobs-header">
          <div>
            <h1>Talent Pool ({pool.length})</h1>
            <p>Keep promising candidates who applied to your offers for future opportunities</p>
          </div>
        </div>

        {message.text && (
          <div className={`alert ${message.type === "error" ? "alert-error" : "alert-success"}`}>
            {message.text}
          </div>
        )}

        <div className="m5-card">
          {pool.length === 0 ? (
            <div className="jobs-empty">
              <h3>Your talent pool is empty</h3>
              <p>Save candidates from the Matching &amp; Ranking page or Score Detail view.</p>
            </div>
          ) : (
            <div className="m5-table-wrap">
              <table className="m5-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Source Offer</th>
                    <th>Best Score</th>
                    <th>Note</th>
                    <th>Added</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pool.map((p) => (
                    <tr key={p.pool_id}>
                      <td>
                        <strong>{p.candidate_name}</strong>
                        <div className="text-muted" style={{ fontSize: "0.84rem" }}>
                          {p.headline || p.candidate_email}
                        </div>
                      </td>
                      <td>{p.source_job_title || "—"}</td>
                      <td><strong>{p.best_score !== null ? `${p.best_score}/100` : "—"}</strong></td>
                      <td className="text-muted">{p.note || "—"}</td>
                      <td className="text-muted">{fmtDate(p.added_at)}</td>
                      <td>
                        <button type="button" className="btn-danger btn-sm" onClick={() => remove(p.candidate_id)}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
