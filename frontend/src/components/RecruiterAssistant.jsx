import { useState } from "react";
import { api } from "../auth/api";
import Modal from "./Modal";
import "../styles/assistant.css";

const SUGGESTIONS = [
  "AI developers with Python, LangChain or n8n",
  "React and Node.js candidates in Tunis",
  "Data Science profiles with PyTorch or SQL",
];

const splitList = (value) =>
  Array.isArray(value)
    ? value.map((s) => String(s).trim()).filter(Boolean)
    : String(value || "").split(",").map((s) => s.trim()).filter(Boolean);

function CandidateCard({ row, index }) {
  const id = row.user_id ?? row.candidate_id;
  const title = row.headline || (id ? `Candidate #${id}` : `Candidate #${index + 1}`);
  const hasMatchCount = row.matched_count !== undefined && row.matched_count !== null && row.matched_count !== "";
  const matchedSkills = splitList(row.matched_skills);
  const fullSkills = splitList(row.skills);

  return (
    <article className="ai-assistant-card">
      <div className="ai-assistant-card-head">
        <h4>{title}</h4>
        {hasMatchCount && (
          <span className="ai-assistant-match-badge">{row.matched_count} match(s)</span>
        )}
      </div>

      {(row.location || id) && (
        <div className="ai-assistant-meta">
          {id && <span>ID #{id}</span>}
          {row.location && <span>📍 {row.location}</span>}
        </div>
      )}

      {row.bio && <p className="ai-assistant-bio">{String(row.bio)}</p>}

      {matchedSkills.length > 0 && (
        <div className="ai-assistant-skills-row">
          <span className="ai-assistant-skills-label">Matched skills:</span>
          {matchedSkills.slice(0, 8).map((skill) => (
            <span key={`m-${skill}`} className="ai-assistant-tag matched">✓ {skill}</span>
          ))}
        </div>
      )}

      {fullSkills.length > 0 && (
        <div className="ai-assistant-skills-row">
          <span className="ai-assistant-skills-label">Full stack:</span>
          {fullSkills.slice(0, 10).map((skill) => (
            <span key={`s-${skill}`} className="ai-assistant-tag stack">{skill}</span>
          ))}
        </div>
      )}
    </article>
  );
}

export default function RecruiterAssistant({ open, onClose }) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [showSql, setShowSql] = useState(false);

  const runSearch = async (text) => {
    const query = text.trim();
    if (query.length < 3) {
      setError("Please enter at least 3 characters.");
      return;
    }
    setPrompt(query);
    setError("");
    setLoading(true);
    setShowSql(false);
    try {
      const data = await api("/recruiter/assistant/query", { prompt: query }, "POST");
      setResult(data);
    } catch (err) {
      setError(err.message || "Error while running AI search.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runSearch(prompt);
  };

  return (
    <Modal isOpen={open} onClose={onClose} title="AI Candidate Assistant">
      <div className="ai-assistant-body">
        <p className="ai-assistant-intro">
          Describe the profile you are looking for in natural language. Search runs read-only on candidate profiles.
        </p>

        <div className="ai-assistant-suggestions">
          {SUGGESTIONS.map((item) => (
            <button
              key={item}
              type="button"
              className="ai-assistant-chip"
              disabled={loading}
              onClick={() => runSearch(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <form className="ai-assistant-form" onSubmit={handleSubmit}>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., AI developer with Python and LangChain..."
            maxLength={500}
            disabled={loading}
          />
          <button type="submit" className="btn-primary btn-sm" disabled={loading}>
            {loading ? "Searching..." : "Send"}
          </button>
        </form>

        {error && <div className="error-message">{error}</div>}

        {result && (
          <div className="ai-assistant-results">
            <div className="ai-assistant-summary">
              <p>{result.explanation}</p>
              <span className="ai-assistant-count">{result.count} candidate(s) found</span>
            </div>

            {result.candidates?.length > 0 ? (
              <div className="ai-assistant-list">
                {result.candidates.map((row, idx) => (
                  <CandidateCard key={row.user_id ?? row.candidate_id ?? idx} row={row} index={idx} />
                ))}
              </div>
            ) : (
              <p className="ai-assistant-empty">No candidates match this query.</p>
            )}

            <button
              type="button"
              className="ai-assistant-sql-toggle"
              onClick={() => setShowSql((prev) => !prev)}
            >
              {showSql ? "Hide generated SQL" : "View generated SQL"}
            </button>
            {showSql && <pre className="ai-assistant-sql">{result.sql}</pre>}
          </div>
        )}
      </div>
    </Modal>
  );
}
