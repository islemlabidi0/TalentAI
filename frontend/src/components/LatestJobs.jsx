import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import "./LatestJobs.css";

export default function LatestJobs() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState([]);

  useEffect(() => {
    api("/public/jobs").then((d) => setJobs(d.jobs)).catch(() => setJobs([]));
  }, []);

  if (jobs.length === 0) return null;

  return (
    <section className="latest-jobs">
      <h2>Latest job offers</h2>
      <div className="latest-grid">
        {jobs.map((j) => (
          <article key={j.job_id} className="latest-card">
            <h3>{j.title}</h3>
            <p>{j.company_name}</p>
            <p>{[j.location, j.contract_type].filter(Boolean).join(" · ")}</p>
            <Link to={user ? `/jobs/${j.job_id}` : "/login"}>
              {user ? "View offer →" : "Log in to apply →"}
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}