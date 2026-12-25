// Saves a finished run. The server is the only store: no copy is kept in the
// browser and nothing goes to any other service.

const ATTEMPTS = 3;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Starts a run on the server: { runId, plan }. The plan holds everything random.
export async function startRun() {
  const res = await fetch('/api/runs/start', { method: 'POST', credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { code: data.code });
  return data;
}

export async function saveRun(telemetry, language) {
  const payload = {
    username: telemetry.username,
    runId: telemetry.runId,
    device: telemetry.device,
    language,
    log: telemetry.log,
  };
  // Network errors and 5xx are retried; the server answers a repeat of a
  // finished run with the stored outcome.
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch('/api/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return { success: true, ...data };
      if (response.status < 500) return { success: false, report: 'failed', error: data.error || `HTTP ${response.status}` };
    } catch (error) {
      console.warn(`Run save attempt ${attempt} failed:`, error);
    }
    if (attempt < ATTEMPTS) await wait(1500 * attempt);
  }
  return { success: false, report: 'failed', error: 'Network error' };
}

// Earlier versions kept a copy of every run in this browser.
const OLD_COPIES = 'escape_room_assessments';

function rewriteOldCopies(keep) {
  try {
    const raw = localStorage.getItem(OLD_COPIES);
    if (!raw) return;
    const list = JSON.parse(raw);
    const kept = Array.isArray(list) ? list.filter(keep) : [];
    if (kept.length === 0) localStorage.removeItem(OLD_COPIES);
    else localStorage.setItem(OLD_COPIES, JSON.stringify(kept));
  } catch {
    // Storage blocked or unreadable: nothing we can do from here.
  }
}

export const expireOldCopies = (days) => rewriteOldCopies((r) => new Date(r?.timestamp).getTime() > Date.now() - days * 86400000);
export const deleteOldCopies = (username) => rewriteOldCopies((r) => r?.username !== username);
