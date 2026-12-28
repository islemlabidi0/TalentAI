const DEFAULT_ML_URL = "http://127.0.0.1:8000";

function getMlBaseUrl() {
  return (process.env.ML_SERVICE_URL || DEFAULT_ML_URL).replace(/\/+$/, "");
}

async function postJson(endpoint, body, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getMlBaseUrl()}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) {
      throw new Error(json?.error || `ML service returned HTTP ${res.status}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function scoreCandidateForJob(candidatePayload, jobPayload) {
  return postJson("/score", { candidate: candidatePayload, job: jobPayload });
}

async function computeRankingMetrics(items, k = 5, threshold = 1.0) {
  return postJson("/metrics", { items, k, threshold });
}

async function checkMlHealth(timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getMlBaseUrl()}/health`, { signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status };
    const data = await res.json();
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  getMlBaseUrl,
  scoreCandidateForJob,
  computeRankingMetrics,
  checkMlHealth,
};
