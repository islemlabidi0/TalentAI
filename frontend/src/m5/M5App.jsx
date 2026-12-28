import { useCallback, useEffect, useState } from 'react'
import { api, clearToken, refreshSession } from './api.js'

const DECISION_LABEL = {
  PRESELECTED: 'Preselected',
  BORDERLINE: 'To review',
  REJECTED: 'Not retained',
}

const EDUCATION_LEVELS = ['', 'High School', 'Associate', 'Bachelor', 'Master', 'PhD']

function fmtDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString()
}

function DecisionPill({ decision, alert, locked }) {
  if (!decision) return <span className="m5-pill pill-neutral">Pending</span>
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      <span className={`m5-pill pill-${decision}`}>{DECISION_LABEL[decision] || decision}</span>
      {alert && <span className="m5-pill pill-BORDERLINE" title="Eliminatory criterion missed">⚠ Review</span>}
      {locked && <span className="m5-pill pill-info" title="Manual decision locked">🔒 Manual</span>}
    </span>
  )
}

function NotificationBell({ notifications, unreadCount, onOpen, onMarkRead, onMarkAll, open }) {
  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        className="m5-bell-btn"
        aria-label="Notifications"
        onClick={onOpen}
      >
        🔔
        {unreadCount > 0 && <span className="m5-bell-count">{unreadCount}</span>}
      </button>
      {open && (
        <div className="m5-bell-popover">
          <div className="m5-bell-head">
            <strong>Notifications ({unreadCount} unread)</strong>
            <button type="button" className="m5-btn m5-btn-outline m5-btn-sm" onClick={onMarkAll}>
              Mark all read
            </button>
          </div>
          {notifications.length === 0 ? (
            <div style={{ padding: 20 }} className="m5-muted">No notifications yet.</div>
          ) : (
            notifications.slice(0, 12).map((n) => (
              <div
                key={n.notification_id}
                className={`m5-bell-item ${n.is_read ? '' : 'unread'}`}
                onClick={() => !n.is_read && onMarkRead(n.notification_id)}
              >
                <div className="m5-bell-title">{n.title || n.event_type || 'Notification'}</div>
                <div className="m5-bell-msg">{n.message}</div>
                <div className="m5-bell-time">{fmtDate(n.created_at)}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

function LoginScreen({ onLoggedIn }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await api('/auth/login', { email, password })
      onLoggedIn(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="m5-login-wrap">
      <div className="m5-login-card">
        <h1>🎯 TalentAI — M5</h1>
        <p className="m5-login-sub">Matching &amp; Notifications Workspace (uses real M1 authentication)</p>
        {error && <div className="m5-alert m5-alert-error">{error}</div>}
        <form onSubmit={submit}>
          <div className="m5-field">
            <label htmlFor="m5-email">Email</label>
            <input id="m5-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <div className="m5-field">
            <label htmlFor="m5-password">Password</label>
            <input id="m5-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <button type="submit" className="m5-btn m5-btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
        <p className="m5-muted" style={{ marginTop: 18, marginBottom: 0 }}>
          Sign in with any verified M1 account. Demo recruiter (after running demo seed):{' '}
          <code>recruiter.demo@demo.talentai.local</code>
        </p>
      </div>
    </div>
  )
}

function RankingView({ jobs, selectedJobId, onSelectJob, onOpenDetail, onReloadJobs, toast }) {
  const [ranking, setRanking] = useState([])
  const [jobInfo, setJobInfo] = useState(null)
  const [criteria, setCriteria] = useState(null)
  const [showCriteria, setShowCriteria] = useState(false)
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [fieldsText, setFieldsText] = useState('')

  const loadRanking = useCallback(async () => {
    if (!selectedJobId) return
    try {
      const q = filter ? `?decision=${filter}` : ''
      const [rankData, critData] = await Promise.all([
        api(`/m5/jobs/${selectedJobId}/ranking${q}`),
        api(`/m5/jobs/${selectedJobId}/criteria`),
      ])
      setJobInfo(rankData.job)
      setRanking(rankData.ranking)
      setCriteria(critData)
      setFieldsText((critData.education_fields || []).join(', '))
    } catch (err) {
      toast(err.message, 'error')
    }
  }, [selectedJobId, filter, toast])

  useEffect(() => {
    loadRanking()
  }, [loadRanking])

  async function handleRescore() {
    if (!selectedJobId) return
    setBusy(true)
    try {
      await api(`/m5/jobs/${selectedJobId}/rescore`, { runNow: true }, 'POST')
      await loadRanking()
      await onReloadJobs()
      toast('All applications re-scored.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveCriteria(e) {
    e.preventDefault()
    if (!criteria) return
    setBusy(true)
    try {
      const payload = {
        min_years: criteria.min_years === '' || criteria.min_years === null ? null : Number(criteria.min_years),
        experience_eliminatory: Boolean(criteria.experience_eliminatory),
        education_level: criteria.education_level || null,
        education_fields: fieldsText.split(',').map((s) => s.trim()).filter(Boolean),
        education_eliminatory: Boolean(criteria.education_eliminatory),
        skill_flags: (criteria.requirements || []).map((r) => ({
          skill_id: Number(r.skill_id),
          is_eliminatory: Boolean(r.is_eliminatory),
        })),
      }
      await api(`/m5/jobs/${selectedJobId}/criteria?runNow=true`, payload, 'PUT')
      setShowCriteria(false)
      await loadRanking()
      await onReloadJobs()
      toast('Criteria saved and applications re-scored.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleAddToPool(candidateId) {
    try {
      await api('/m5/talent-pool', { candidateId: Number(candidateId), note: `Saved from ${jobInfo?.title || 'ranking'}` })
      await loadRanking()
      toast('Candidate added to talent pool.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  const toggleSkillFlag = (skillId) => {
    setCriteria((prev) => ({
      ...prev,
      requirements: prev.requirements.map((r) =>
        r.skill_id === skillId ? { ...r, is_eliminatory: !r.is_eliminatory } : r
      ),
    }))
  }

  return (
    <>
      <div className="m5-card">
        <div className="m5-card-head">
          <div>
            <h2>Candidate Ranking</h2>
            <p className="m5-muted" style={{ margin: '4px 0 0' }}>
              Skills 40% · Experience 25% · Education 15% · Text similarity 20% — personal data excluded
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="m5-btn m5-btn-outline" disabled={!selectedJobId} onClick={() => setShowCriteria((v) => !v)}>
              {showCriteria ? 'Hide Criteria' : '⚙ Matching Criteria'}
            </button>
            <button type="button" className="m5-btn m5-btn-primary" disabled={!selectedJobId || busy} onClick={handleRescore}>
              {busy ? 'Scoring...' : '↻ Re-score All'}
            </button>
          </div>
        </div>

        <div className="m5-grid-2" style={{ alignItems: 'end' }}>
          <div className="m5-field" style={{ marginBottom: 0 }}>
            <label htmlFor="m5-job-select">Select Offer</label>
            <select id="m5-job-select" value={selectedJobId} onChange={(e) => onSelectJob(e.target.value)}>
              {jobs.length === 0 && <option value="">No jobs found</option>}
              {jobs.map((j) => (
                <option key={j.job_id} value={j.job_id}>
                  {j.title} ({j.applications_count} apps · v{j.criteria_version})
                </option>
              ))}
            </select>
          </div>
          <div className="m5-field" style={{ marginBottom: 0 }}>
            <label htmlFor="m5-decision-filter">Filter by Decision</label>
            <select id="m5-decision-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All decisions</option>
              <option value="PRESELECTED">Preselected</option>
              <option value="BORDERLINE">To review</option>
              <option value="REJECTED">Not retained</option>
            </select>
          </div>
        </div>

        {jobInfo && (
          <div className="m5-muted" style={{ marginTop: 12 }}>
            Thresholds: preselected ≥ <strong>{jobInfo.preselect_threshold}</strong> · to review{' '}
            <strong>{jobInfo.borderline_threshold}</strong>–<strong>{Number(jobInfo.preselect_threshold) - 1}</strong> ·
            not retained &lt; <strong>{jobInfo.borderline_threshold}</strong> · Criteria version{' '}
            <strong>v{jobInfo.criteria_version}</strong>
          </div>
        )}
      </div>

      {showCriteria && criteria && (
        <form className="m5-card" onSubmit={handleSaveCriteria}>
          <h3>M5 Matching &amp; Eliminatory Criteria</h3>
          <p className="m5-muted" style={{ marginTop: 0 }}>
            Unset minimum experience or education defaults to 100% (not penalized). Eliminatory flags are OFF by default;
            a missed eliminatory criterion sends the candidate to human review (&ldquo;To review&rdquo;).
          </p>
          <div className="m5-grid-2">
            <div className="m5-field">
              <label>Minimum Experience (years)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="50"
                placeholder="Leave blank for no minimum"
                value={criteria.min_years ?? ''}
                onChange={(e) => setCriteria({ ...criteria, min_years: e.target.value })}
              />
              <label style={{ marginTop: 8, fontWeight: 500, display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={Boolean(criteria.experience_eliminatory)}
                  onChange={(e) => setCriteria({ ...criteria, experience_eliminatory: e.target.checked })}
                />
                Eliminatory (send to review if below minimum)
              </label>
            </div>
            <div className="m5-field">
              <label>Required Education Level</label>
              <select
                value={criteria.education_level || ''}
                onChange={(e) => setCriteria({ ...criteria, education_level: e.target.value || null })}
              >
                {EDUCATION_LEVELS.map((lvl) => (
                  <option key={lvl || 'none'} value={lvl}>{lvl || 'No minimum'}</option>
                ))}
              </select>
              <input
                style={{ marginTop: 8 }}
                type="text"
                placeholder="Preferred fields (comma-separated, e.g. Computer Science, AI)"
                value={fieldsText}
                onChange={(e) => setFieldsText(e.target.value)}
              />
              <label style={{ marginTop: 8, fontWeight: 500, display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={Boolean(criteria.education_eliminatory)}
                  onChange={(e) => setCriteria({ ...criteria, education_eliminatory: e.target.checked })}
                />
                Eliminatory (send to review if below required degree)
              </label>
            </div>
          </div>
          <div className="m5-field">
            <label>Skill Requirements — Eliminatory Flags</label>
            {criteria.requirements.length === 0 ? (
              <p className="m5-muted">No skill requirements on this job (manage skills in M2 Recruiter Jobs).</p>
            ) : (
              <div className="m5-chip-list">
                {criteria.requirements.map((r) => (
                  <label
                    key={r.skill_id}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '6px 10px', border: '1px solid #d1d5db', borderRadius: 8, cursor: 'pointer',
                      background: r.is_eliminatory ? '#fef3c7' : '#fff', fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ width: 'auto' }}
                      checked={Boolean(r.is_eliminatory)}
                      onChange={() => toggleSkillFlag(r.skill_id)}
                    />
                    {r.skill_name} ({r.type})
                  </label>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="m5-btn m5-btn-primary" disabled={busy}>Save &amp; Re-score</button>
            <button type="button" className="m5-btn m5-btn-outline" onClick={() => setShowCriteria(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="m5-card">
        {ranking.length === 0 ? (
          <p className="m5-muted" style={{ margin: 0 }}>No applications for this offer yet.</p>
        ) : (
          <div className="m5-table-wrap">
            <table className="m5-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Candidate</th>
                  <th>Score</th>
                  <th>Sub-scores (S / E / Ed / T)</th>
                  <th>Decision</th>
                  <th>Data</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r, idx) => (
                  <tr key={r.application_id}>
                    <td><strong>{idx + 1}</strong></td>
                    <td>
                      <strong>{r.candidate_name}</strong>
                      <div className="m5-muted">{r.candidate_headline || r.candidate_email}</div>
                    </td>
                    <td>
                      <strong style={{ fontSize: 18 }}>
                        {r.compatibility_score !== null ? `${r.compatibility_score}` : '—'}
                      </strong>
                      <span className="m5-muted">/100</span>
                    </td>
                    <td className="m5-muted">
                      {r.skills_score ?? '—'} / {r.experience_score ?? '—'} / {r.education_score ?? '—'} / {r.semantic_score ?? '—'}
                    </td>
                    <td>
                      <DecisionPill decision={r.decision} alert={r.eliminatory_alert} locked={r.manual_locked} />
                    </td>
                    <td>
                      <span className="m5-pill pill-neutral">{r.data_source || '—'}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="m5-btn m5-btn-primary m5-btn-sm" onClick={() => onOpenDetail(r.application_id)}>
                          Score Detail
                        </button>
                        {!r.in_talent_pool ? (
                          <button type="button" className="m5-btn m5-btn-outline m5-btn-sm" onClick={() => handleAddToPool(r.candidate_id)}>
                            + Talent Pool
                          </button>
                        ) : (
                          <span className="m5-pill pill-info">★ Saved</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

function ScoreDetailView({ applicationId, onBack, toast }) {
  const [data, setData] = useState(null)
  const [decision, setDecision] = useState('PRESELECTED')
  const [status, setStatus] = useState('UNDER_REVIEW')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!applicationId) return
    try {
      const res = await api(`/m5/applications/${applicationId}/evaluation`)
      setData(res)
      if (res.evaluation?.decision) setDecision(res.evaluation.decision)
      if (res.application?.status && ['UNDER_REVIEW', 'PRESELECTED', 'ACCEPTED', 'REJECTED'].includes(res.application.status)) {
        setStatus(res.application.status)
      }
    } catch (err) {
      toast(err.message, 'error')
    }
  }, [applicationId, toast])

  useEffect(() => {
    load()
  }, [load])

  async function saveOverride(e) {
    e.preventDefault()
    setSaving(true)
    try {
      await api(`/m5/applications/${applicationId}/decision`, {
        decision,
        override_reason: reason,
        application_status: status,
      }, 'PATCH')
      setReason('')
      await load()
      toast('Manual decision saved (locked from auto re-scoring) and candidate notified.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function addToPool() {
    try {
      await api('/m5/talent-pool', { candidateId: Number(data.application.candidate_id), note: `Added from ${data.application.job_title}` })
      await load()
      toast('Candidate added to talent pool.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  if (!applicationId) {
    return (
      <div className="m5-card">
        <p className="m5-muted">Select a candidate from the Ranking tab to view their score breakdown.</p>
        <button type="button" className="m5-btn m5-btn-primary" onClick={onBack}>← Go to Ranking</button>
      </div>
    )
  }
  if (!data) return <div className="m5-card">Loading score detail...</div>

  const { application: app, evaluation: ev, history } = data
  const bars = ev
    ? [
        { label: 'Skills (40%)', score: ev.skills_score },
        { label: 'Experience (25%)', score: ev.experience_score },
        { label: 'Education (15%)', score: ev.education_score },
        { label: 'Text similarity (20%)', score: ev.semantic_score },
      ]
    : []

  return (
    <>
      <div className="m5-card">
        <div className="m5-card-head">
          <div>
            <button type="button" className="m5-btn m5-btn-outline m5-btn-sm" onClick={onBack} style={{ marginBottom: 8 }}>
              ← Back to Ranking
            </button>
            <h2>{app.candidate_name}</h2>
            <div className="m5-muted">
              {app.job_title} · Application status: <strong>{app.status}</strong> · Source:{' '}
              <span className="m5-pill pill-neutral">{ev?.data_source || '—'}</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="m5-score-big">{ev ? `${ev.compatibility_score}` : '—'}<span style={{ fontSize: 16 }}>/100</span></div>
            <div style={{ marginTop: 8 }}>
              <DecisionPill decision={ev?.decision} alert={ev?.eliminatory_alert} locked={ev?.manual_locked} />
            </div>
            {!app.in_talent_pool && (
              <button type="button" className="m5-btn m5-btn-outline m5-btn-sm" style={{ marginTop: 8 }} onClick={addToPool}>
                + Add to Talent Pool
              </button>
            )}
          </div>
        </div>

        {ev?.eliminatory_alert && (
          <div className="m5-alert m5-alert-warn">
            <strong>⚠ Eliminatory criterion not met — human review required:</strong>{' '}
            {(ev.missed_eliminatory || []).map((m) => m.label).join('; ')}
          </div>
        )}

        {ev?.override_reason && (
          <div className="m5-alert m5-alert-success">
            <strong>🔒 Manual decision locked:</strong> {ev.decision} — {ev.override_reason}
          </div>
        )}

        {ev && (
          <div className="m5-grid-2">
            <div>
              <h3>Sub-scores Breakdown</h3>
              {bars.map((b) => (
                <div className="m5-bar-row" key={b.label}>
                  <div className="m5-bar-label">
                    <span>{b.label}</span>
                    <span>{b.score}/100</span>
                  </div>
                  <div className="m5-bar-track">
                    <div className="m5-bar-fill" style={{ width: `${Math.min(100, Math.max(0, b.score))}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div>
              <h3>Matched Skills ({(ev.matched_skills || []).length})</h3>
              <div className="m5-chip-list" style={{ marginBottom: 14 }}>
                {(ev.matched_skills || []).length === 0 ? (
                  <span className="m5-muted">None</span>
                ) : (
                  ev.matched_skills.map((s, i) => (
                    <span key={i} className={`m5-pill ${s.partial ? 'pill-BORDERLINE' : 'pill-PRESELECTED'}`}>
                      ✓ {s.name}{s.candidate_level ? ` (${s.candidate_level})` : ''}
                    </span>
                  ))
                )}
              </div>
              <h3>Missing Skills ({(ev.missing_skills || []).length})</h3>
              <div className="m5-chip-list">
                {(ev.missing_skills || []).length === 0 ? (
                  <span className="m5-muted">None</span>
                ) : (
                  ev.missing_skills.map((s, i) => (
                    <span key={i} className="m5-pill pill-REJECTED">
                      ✕ {s.name}{s.is_eliminatory ? ' ⚠' : ''}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {ev && (
        <div className="m5-card">
          <h3>Score Explanation</h3>
          <div className="m5-explain">{ev.explanation}</div>
        </div>
      )}

      <div className="m5-grid-2">
        <form className="m5-card" onSubmit={saveOverride}>
          <h3>Manual Decision (Final Word)</h3>
          <p className="m5-muted" style={{ marginTop: 0 }}>
            Saving a manual decision locks it so automatic re-scoring never overwrites it. Changing the application status notifies the candidate.
          </p>
          <div className="m5-field">
            <label>Decision</label>
            <select value={decision} onChange={(e) => setDecision(e.target.value)}>
              <option value="PRESELECTED">Preselected</option>
              <option value="BORDERLINE">To review</option>
              <option value="REJECTED">Not retained</option>
            </select>
          </div>
          <div className="m5-field">
            <label>Application Status (notifies candidate)</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="UNDER_REVIEW">Under review</option>
              <option value="PRESELECTED">Preselected</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
          <div className="m5-field">
            <label>Reason *</label>
            <textarea rows={3} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain your decision..." />
          </div>
          <button type="submit" className="m5-btn m5-btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Manual Decision'}
          </button>
        </form>

        <div className="m5-card">
          <h3>Application Status History</h3>
          {history.length === 0 ? (
            <p className="m5-muted">No status history recorded.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {history.map((h) => (
                <li key={h.history_id} style={{ marginBottom: 8 }}>
                  <strong>{h.status}</strong> <span className="m5-muted">— {fmtDate(h.changed_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}

function TalentPoolView({ toast }) {
  const [pool, setPool] = useState([])
  const load = useCallback(async () => {
    try {
      setPool(await api('/m5/talent-pool'))
    } catch (err) {
      toast(err.message, 'error')
    }
  }, [toast])

  useEffect(() => { load() }, [load])

  async function remove(candidateId) {
    try {
      await api(`/m5/talent-pool/${candidateId}`, undefined, 'DELETE')
      await load()
      toast('Removed from talent pool.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  return (
    <div className="m5-card">
      <div className="m5-card-head">
        <h2>Talent Pool ({pool.length})</h2>
        <span className="m5-muted">Only candidates who applied to your offers can be saved here.</span>
      </div>
      {pool.length === 0 ? (
        <p className="m5-muted" style={{ margin: 0 }}>Your talent pool is empty. Save candidates from Ranking or Score Detail.</p>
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
                    <div className="m5-muted">{p.headline || p.candidate_email}</div>
                  </td>
                  <td>{p.source_job_title || '—'}</td>
                  <td><strong>{p.best_score !== null ? `${p.best_score}/100` : '—'}</strong></td>
                  <td className="m5-muted">{p.note || '—'}</td>
                  <td className="m5-muted">{fmtDate(p.added_at)}</td>
                  <td>
                    <button type="button" className="m5-btn m5-btn-danger m5-btn-sm" onClick={() => remove(p.candidate_id)}>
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
  )
}

function TasksAndMetricsView({ toast }) {
  const [tasks, setTasks] = useState([])
  const [metrics, setMetrics] = useState(null)

  const loadTasks = useCallback(async () => {
    try {
      setTasks(await api('/m5/tasks'))
    } catch (err) {
      toast(err.message, 'error')
    }
  }, [toast])

  useEffect(() => { loadTasks() }, [loadTasks])

  async function processNow() {
    try {
      await api('/m5/tasks/process', { ignoreNextRunAt: true })
      await loadTasks()
      toast('Worker pass completed.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  async function computeSampleMetrics() {
    try {
      const res = await api('/m5/metrics', {
        k: 3,
        threshold: 2,
        items: [
          { id: 'A', system_score: 88, human_relevance: 3 },
          { id: 'B', system_score: 72, human_relevance: 2 },
          { id: 'C', system_score: 61, human_relevance: 1 },
          { id: 'D', system_score: 38, human_relevance: 0 },
        ],
      })
      setMetrics(res)
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  return (
    <>
      <div className="m5-card">
        <div className="m5-card-head">
          <h2>Background Matching Tasks (Retry Policy: max 3)</h2>
          <button type="button" className="m5-btn m5-btn-primary" onClick={processNow}>▶ Run Worker Pass</button>
        </div>
        {tasks.length === 0 ? (
          <p className="m5-muted">No matching tasks recorded yet.</p>
        ) : (
          <div className="m5-table-wrap">
            <table className="m5-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Type</th>
                  <th>Job</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Last Error</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.task_id}>
                    <td>#{t.task_id}</td>
                    <td>{t.task_type}</td>
                    <td>{t.job_title || t.job_id}</td>
                    <td><span className={`m5-pill ${t.status === 'COMPLETED' ? 'pill-PRESELECTED' : t.status === 'FAILED' ? 'pill-REJECTED' : 'pill-BORDERLINE'}`}>{t.status}</span></td>
                    <td>{t.attempts}/{t.max_attempts}</td>
                    <td className="m5-muted">{t.last_error || '—'}</td>
                    <td className="m5-muted">{fmtDate(t.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="m5-card">
        <div className="m5-card-head">
          <h2>Ranking Quality Metrics (US-1014)</h2>
          <button type="button" className="m5-btn m5-btn-outline" onClick={computeSampleMetrics}>Compute Sample Evaluation</button>
        </div>
        {metrics ? (
          <div className="m5-grid-4">
            <div className="m5-stat-box"><strong>{metrics.ndcg_at_k}</strong><span>NDCG@{metrics.k}</span></div>
            <div className="m5-stat-box"><strong>{metrics.precision_at_k}</strong><span>Precision@{metrics.k}</span></div>
            <div className="m5-stat-box"><strong>{metrics.mrr}</strong><span>MRR</span></div>
            <div className="m5-stat-box"><strong>{metrics.spearman}</strong><span>Spearman Corr.</span></div>
          </div>
        ) : (
          <p className="m5-muted" style={{ margin: 0 }}>Click the button above or POST to <code>/api/m5/metrics</code> with your hand-ranked set.</p>
        )}
      </div>
    </>
  )
}

function NotificationsView({ notifications, onMarkRead, onMarkAll }) {
  return (
    <div className="m5-card">
      <div className="m5-card-head">
        <h2>Notifications</h2>
        <button type="button" className="m5-btn m5-btn-outline" onClick={onMarkAll}>Mark all as read</button>
      </div>
      {notifications.length === 0 ? (
        <p className="m5-muted" style={{ margin: 0 }}>You have no notifications yet.</p>
      ) : (
        notifications.map((n) => (
          <div
            key={n.notification_id}
            style={{
              padding: '14px 16px',
              borderRadius: 10,
              marginBottom: 10,
              border: '1px solid #e5e7eb',
              background: n.is_read ? '#fff' : '#eef2ff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div>
              <strong>{n.title || n.event_type || 'Notification'}</strong>
              <div>{n.message}</div>
              <div className="m5-muted">{fmtDate(n.created_at)}</div>
            </div>
            {!n.is_read && (
              <button type="button" className="m5-btn m5-btn-primary m5-btn-sm" onClick={() => onMarkRead(n.notification_id)}>
                Mark read
              </button>
            )}
          </div>
        ))
      )}
    </div>
  )
}

function PreferencesView({ toast }) {
  const [prefs, setPrefs] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api('/m5/preferences').then(setPrefs).catch((err) => toast(err.message, 'error'))
  }, [toast])

  async function save() {
    setSaving(true)
    try {
      const updated = await api('/m5/preferences', {
        in_app_enabled: Boolean(prefs.in_app_enabled),
        email_enabled: Boolean(prefs.email_enabled),
        events_new_application: Boolean(prefs.events_new_application),
        events_evaluation_ready: Boolean(prefs.events_evaluation_ready),
        events_status_change: Boolean(prefs.events_status_change),
      }, 'PUT')
      setPrefs(updated)
      toast('Notification preferences saved.', 'success')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  if (!prefs) return <div className="m5-card">Loading preferences...</div>

  const items = [
    { key: 'in_app_enabled', title: 'In-app notifications', desc: 'Show alerts inside the TalentAI notification bell.' },
    { key: 'email_enabled', title: 'Email notifications', desc: 'Send emails (or console previews in development mode).' },
    { key: 'events_new_application', title: 'New application events', desc: 'Notify recruiters when a candidate applies.' },
    { key: 'events_evaluation_ready', title: 'Evaluation ready events', desc: 'Notify recruiters when automatic matching finishes.' },
    { key: 'events_status_change', title: 'Application status changes', desc: 'Notify candidates whenever their application status changes.' },
  ]

  return (
    <div className="m5-card" style={{ maxWidth: 680 }}>
      <h2>Notification Preferences</h2>
      <p className="m5-muted">Choose how and when TalentAI notifies you.</p>
      {items.map((item) => (
        <div className="m5-toggle-row" key={item.key}>
          <div>
            <strong>{item.title}</strong>
            <div className="m5-muted">{item.desc}</div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(prefs[item.key])}
            onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.checked })}
            style={{ width: 20, height: 20, cursor: 'pointer' }}
          />
        </div>
      ))}
      <div style={{ marginTop: 18 }}>
        <button type="button" className="m5-btn m5-btn-primary" disabled={saving} onClick={save}>
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </div>
    </div>
  )
}

export default function M5App() {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)
  const [tab, setTab] = useState('ranking')
  const [jobs, setJobs] = useState([])
  const [selectedJobId, setSelectedJobId] = useState('')
  const [selectedAppId, setSelectedAppId] = useState('')
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [bellOpen, setBellOpen] = useState(false)
  const [banner, setBanner] = useState(null)

  const toast = useCallback((text, type = 'success') => {
    setBanner({ text, type })
    setTimeout(() => setBanner(null), 4500)
  }, [])

  const loadNotifications = useCallback(async () => {
    if (!user) return
    try {
      const data = await api('/m5/notifications')
      setNotifications(data.notifications)
      setUnreadCount(data.unreadCount)
    } catch {
      // ignore transient polling error
    }
  }, [user])

  const loadJobs = useCallback(async () => {
    if (!user || user.role !== 'RECRUITER') return
    try {
      const list = await api('/m5/jobs')
      setJobs(list)
      setSelectedJobId((prev) => prev || (list[0]?.job_id ? String(list[0].job_id) : ''))
    } catch (err) {
      toast(err.message, 'error')
    }
  }, [user, toast])

  useEffect(() => {
    refreshSession()
      .then((u) => {
        setUser(u)
        if (u && u.role !== 'RECRUITER') setTab('notifications')
      })
      .finally(() => setBooting(false))
  }, [])

  useEffect(() => {
    if (!user) return
    const params = new URLSearchParams(window.location.search)
    const t = params.get('tab')
    const jid = params.get('jobId')
    const aid = params.get('applicationId')
    if (t) setTab(t)
    if (jid) setSelectedJobId(jid)
    if (aid) setSelectedAppId(aid)
    loadNotifications()
    if (user.role === 'RECRUITER') loadJobs()
    else setTab(t || 'notifications')
  }, [user, loadNotifications, loadJobs])

  async function markRead(id) {
    await api(`/m5/notifications/${id}/read`, undefined, 'PATCH')
    await loadNotifications()
  }

  async function markAllRead() {
    await api('/m5/notifications/read-all', undefined, 'POST')
    await loadNotifications()
  }

  async function logout() {
    await api('/auth/logout', undefined, 'POST').catch(() => {})
    clearToken()
    setUser(null)
  }

  if (booting) return <div style={{ padding: 40, textAlign: 'center' }}>Loading TalentAI M5...</div>
  if (!user) {
    return (
      <LoginScreen
        onLoggedIn={(u) => {
          setUser(u)
          setTab(u.role === 'RECRUITER' ? 'ranking' : 'notifications')
        }}
      />
    )
  }

  const isRecruiter = user.role === 'RECRUITER'

  return (
    <>
      <header className="m5-header">
        <div className="m5-brand">
          🎯 TalentAI <span className="m5-badge-env">M5</span>
        </div>
        <nav className="m5-nav">
          {isRecruiter && (
            <>
              <button type="button" className={tab === 'ranking' ? 'active' : ''} onClick={() => setTab('ranking')}>
                Ranking
              </button>
              <button type="button" className={tab === 'detail' ? 'active' : ''} onClick={() => setTab('detail')}>
                Score Detail
              </button>
              <button type="button" className={tab === 'pool' ? 'active' : ''} onClick={() => setTab('pool')}>
                Talent Pool
              </button>
              <button type="button" className={tab === 'tasks' ? 'active' : ''} onClick={() => setTab('tasks')}>
                Tasks &amp; Metrics
              </button>
            </>
          )}
          <button type="button" className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}>
            Notifications
          </button>
          <button type="button" className={tab === 'preferences' ? 'active' : ''} onClick={() => setTab('preferences')}>
            Settings
          </button>
        </nav>
        <div className="m5-right">
          <NotificationBell
            notifications={notifications}
            unreadCount={unreadCount}
            open={bellOpen}
            onOpen={() => {
              const next = !bellOpen
              setBellOpen(next)
              if (next) loadNotifications()
            }}
            onMarkRead={markRead}
            onMarkAll={markAllRead}
          />
          <div className="m5-user-pill">
            <strong>{user.fullName}</strong>
            <small>{user.role.toLowerCase()}</small>
          </div>
          <button type="button" className="m5-btn m5-btn-ghost m5-btn-sm" onClick={logout}>Logout</button>
        </div>
      </header>

      <main className="m5-main">
        {banner && (
          <div className={`m5-alert ${banner.type === 'error' ? 'm5-alert-error' : 'm5-alert-success'}`}>
            {banner.text}
          </div>
        )}

        {isRecruiter && tab === 'ranking' && (
          <RankingView
            jobs={jobs}
            selectedJobId={selectedJobId}
            onSelectJob={setSelectedJobId}
            onReloadJobs={loadJobs}
            onOpenDetail={(appId) => {
              setSelectedAppId(String(appId))
              setTab('detail')
            }}
            toast={toast}
          />
        )}

        {isRecruiter && tab === 'detail' && (
          <ScoreDetailView
            applicationId={selectedAppId}
            onBack={() => setTab('ranking')}
            toast={toast}
          />
        )}

        {isRecruiter && tab === 'pool' && <TalentPoolView toast={toast} />}
        {isRecruiter && tab === 'tasks' && <TasksAndMetricsView toast={toast} />}

        {tab === 'notifications' && (
          <NotificationsView
            notifications={notifications}
            onMarkRead={markRead}
            onMarkAll={markAllRead}
          />
        )}

        {tab === 'preferences' && <PreferencesView toast={toast} />}
      </main>
    </>
  )
}
