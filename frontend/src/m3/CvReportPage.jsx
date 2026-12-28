import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../auth/api";
import Header from "../components/Header";
import "../styles/jobs.css";
import "../m5/m5.css";
import "./m3.css";

// Même grille que MAX_POINTS dans ml-service/ats.py : si l'une change, changer l'autre.
const CRITERIA = [
  { key: "sections", label: "Sections", max: 30 },
  { key: "descriptions", label: "Experience descriptions", max: 20 },
  { key: "dates", label: "Experience dates", max: 15 },
  { key: "skills", label: "Skills", max: 15 },
  { key: "contact", label: "Contact details", max: 10 },
  { key: "length", label: "Length", max: 10 },
];

function levelOf(score) {
  if (score >= 80) return { name: "good", label: "Good" };
  if (score >= 50) return { name: "medium", label: "To improve" };
  return { name: "weak", label: "Weak" };
}

const formatPoints = (value) => Number(Number(value).toFixed(1));   // 7.5 reste 7.5, 15.00 devient 15

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

function CriterionRow({ criterion, issue }) {
  // le service n'envoie un « issue » que pour les critères qui ont perdu des points
  const points = issue ? issue.points : criterion.max;
  return (
    <div className="m5-bar-row">
      <div className="m5-bar-label">
        <span>{criterion.label}</span>
        <span>{formatPoints(points)} / {criterion.max}</span>
      </div>
      <div className="m5-bar-track" aria-hidden="true">
        <div
          className={`m3-bar-fill ${issue ? "medium" : "good"}`}
          style={{ width: `${(points / criterion.max) * 100}%` }}
        />
      </div>
      {issue && <p className="m3-issue">{issue.message}</p>}
    </div>
  );
}

// Page vide avec un message et un bouton : aucun CV, ou note pas encore calculée
function EmptyState({ title, text, button, onClick }) {
  return (
    <div className="jobs-empty">
      <h3>{title}</h3>
      <p>{text}</p>
      <button type="button" className="btn-primary" onClick={onClick}>{button}</button>
    </div>
  );
}

function Report({ cv, onUpload }) {
  const score = Number(cv.ats_score);
  const level = levelOf(score);
  const issues = cv.issues || [];
  const advice = cv.recommendations || [];

  return (
    <>
      <div className="m5-card m3-summary">
        <div className="m3-summary-text">
          <h2>{cv.file_name}</h2>
          <p className="text-muted">Analyzed on {formatDate(cv.uploaded_at)}</p>
        </div>
        <div className="m3-score">
          <span className="m5-score-big">{formatPoints(score)}</span>
          <span className="text-muted">/ 100</span>
          <span className={`m5-pill m3-level ${level.name}`}>{level.label}</span>
        </div>
      </div>

      <div className="m5-grid-2 m3-columns">
        <section className="m5-card">
          <h3>Your points</h3>
          {CRITERIA.map((criterion) => (
            <CriterionRow
              key={criterion.key}
              criterion={criterion}
              issue={issues.find((item) => item.key === criterion.key)}
            />
          ))}
        </section>

        <section className="m5-card">
          <h3>What to fix first</h3>
          {advice.length === 0 ? (
            <p>Nothing to fix: your CV follows all our rules.</p>
          ) : (
            <ol className="m3-advice">
              {advice.map((item) => (
                <li key={item.message}>
                  <span className="m5-pill m3-gain">+{formatPoints(item.points)} points</span>
                  <span>{item.message}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="m3-note">
            This score measures how clear and complete your CV is. It does not decide any application.
          </p>
          <button type="button" className="btn-outline" onClick={onUpload}>Upload a new CV</button>
        </section>
      </div>
    </>
  );
}

export default function CvReportPage() {
  const navigate = useNavigate();
  const [cv, setCv] = useState(null);          // null = aucun CV
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("/me/cv")
      .then((cvs) => { if (active) setCv(cvs[0] || null); })     // le plus récent est le premier
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  // L'envoi reste dans la page profil, car il remplit aussi le profil du candidat
  const goToUpload = () => navigate("/candidate", { state: { openCvUpload: true } });

  let content;
  if (loading) {
    content = <div className="m5-card">Loading your report...</div>;
  } else if (error) {
    content = <div className="alert alert-error">{error}</div>;
  } else if (!cv) {
    content = (
      <EmptyState
        title="No CV yet"
        text="Upload your CV to get a score out of 100 and advice to improve it."
        button="Upload your CV"
        onClick={goToUpload}
      />
    );
  } else if (cv.ats_score === null) {
    content = (
      <EmptyState
        title="Score not available yet"
        text={`We could not score "${cv.file_name}". Upload it again to get your score.`}
        button="Upload your CV again"
        onClick={goToUpload}
      />
    );
  } else {
    content = <Report cv={cv} onUpload={goToUpload} />;
  }

  return (
    <>
      <Header />
      <main className="jobs-page m3-page">
        <div className="jobs-header">
          <div>
            <h1>CV Report</h1>
            <p>How clear and complete your CV is, and what to improve</p>
          </div>
        </div>
        {content}
      </main>
    </>
  );
}
