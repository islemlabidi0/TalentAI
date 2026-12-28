/**
 * TalentAI M3 — Note ATS d'un CV.
 *
 * Demande la note au service Python (ml-service, route /ats) et la range dans cv_analyses.
 *
 * Si le service Python est arrêté, l'upload du CV continue quand même : la note reste vide
 * (ats_score = NULL) et le statut reste COMPLETED, car M5 ne lit que les analyses COMPLETED.
 */
const DEFAULT_ML_URL = "http://127.0.0.1:8000";

async function requestAtsScore({ text, parsedData, pageCount }, timeoutMs = 5000) {
  const baseUrl = (process.env.ML_SERVICE_URL || DEFAULT_ML_URL).replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/ats`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, parsed_data: parsedData, page_count: pageCount }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`ML service returned HTTP ${res.status}`);
  return res.json();
}

async function scoreAndSaveCv(db, cvId, input) {
  try {
    const ats = await requestAtsScore(input);
    await db.query(
      `UPDATE cv_analyses
       SET ats_score = $1, issues = $2, recommendations = $3
       WHERE cv_id = $4`,
      [ats.ats_score, JSON.stringify(ats.issues), JSON.stringify(ats.recommendations), cvId]
    );
    return ats;
  } catch (error) {
    // Pas de contenu du CV dans les logs : seulement la raison de l'échec
    console.error("M3: ATS score not available:", error.message);
    return null;
  }
}

module.exports = { requestAtsScore, scoreAndSaveCv };
