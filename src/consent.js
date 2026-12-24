// Client side of the consent and "My data" endpoints.
async function call(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
  return data;
}

export const loadConsent = () => call('/api/consent');
export const saveConsent = (answer) => call('/api/consent', { method: 'POST', body: JSON.stringify(answer) });
export const loadMyData = () => call('/api/my-data');
export const setSharing = (share, locale) => call('/api/my-data/sharing', { method: 'POST', body: JSON.stringify({ share, locale }) });
export const deleteMyData = () => call('/api/my-data', { method: 'DELETE', body: JSON.stringify({ confirm: true }) });

let noticePromise = null;
// { version, retentionDays, privacyPolicyUrl, contact }
export function loadNoticeInfo() {
  if (!noticePromise) {
    noticePromise = fetch('/api/status').then((r) => r.json()).then((d) => d.notice);
    noticePromise.catch(() => { noticePromise = null; });
  }
  return noticePromise;
}
