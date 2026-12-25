import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trophy, CheckCircle2, Clock, Loader2, ArrowLeft } from 'lucide-react';
import { formatDuration } from '../session';

// End screen for a Zeckathon contest run (RETURN_FLOW… A3).
//   • the result is shown first; NO automatic redirect
//   • "Back to Zeckathon" appears once the save call has answered (recorded,
//     pending or failed) and opens the server-given returnUrl in the same tab
//   • pending/failed → button + "Your score will appear on Zeckathon shortly";
//     a pending report is polled so the line can flip to "recorded"
//   • D4: no score number until a primary score is ratified — systems restored + time
//   • the screening report (traits) is never shown for event runs (D6)
const POLL_MS = 5000;
const POLL_MAX = 24; // ≈2 minutes

export default function EventEndScreen({ telemetry, syncStatus, fallbackReturnUrl, onOpenMyData }) {
  const { t } = useTranslation();
  const loading = !syncStatus || syncStatus.loading;
  const [report, setReport] = useState(null);

  useEffect(() => {
    if (!loading) setReport(syncStatus.report || 'failed');
  }, [loading, syncStatus]);

  // Poll the run's report state while it is pending.
  useEffect(() => {
    if (report !== 'pending') return undefined;
    let polls = 0;
    let cancelled = false;
    const timer = setInterval(() => {
      polls += 1;
      if (polls > POLL_MAX) { clearInterval(timer); return; }
      fetch('/api/events/run-status', { credentials: 'include' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data?.report === 'recorded') {
            setReport('recorded');
            clearInterval(timer);
          }
        })
        .catch(() => {});
    }, POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [report]);

  const summary = syncStatus?.summary || fallbackSummary(telemetry);
  const returnUrl = syncStatus?.returnUrl || fallbackReturnUrl;

  return (
    <div className="animate-fade-in" style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '32px 20px', background: '#0B0D10',
    }}>
      <div className="matte-card" style={{
        width: '100%', maxWidth: '520px', padding: '32px 30px', background: 'var(--bg-card)',
        display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'center',
        boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
          <Trophy size={34} style={{ color: 'var(--accent-cyan)' }} />
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', fontFamily: 'var(--font-title)' }}>
            {t('results.event.badge')}
          </span>
          <h1 className="heading-font" style={{ fontSize: '1.7rem', fontWeight: 700, color: '#fafafa', margin: 0 }}>
            {summary.completed ? t('results.event.completeTitle') : t('results.event.incompleteTitle')}
          </h1>
          {telemetry?.username && (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>{telemetry.username}</p>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '24px', flexWrap: 'wrap', color: '#fafafa', fontSize: '0.98rem' }}>
          {typeof summary.systemsRestored === 'number' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={16} style={{ color: 'var(--accent-green)' }} />
              {t('results.event.systems', { done: summary.systemsRestored, total: summary.systemsTotal ?? 5 })}
            </span>
          )}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={16} style={{ color: 'var(--accent-cyan)' }} />
            {t('results.event.time', { time: formatDuration(summary.durationSeconds) })}
          </span>
        </div>

        <p role="status" style={{
          margin: 0, fontSize: '0.9rem', padding: '10px 14px', borderRadius: '6px',
          color: report === 'recorded' ? 'var(--accent-green)' : 'var(--text-muted)',
          background: report === 'recorded' ? 'rgba(16, 185, 129, 0.06)' : 'rgba(255,255,255,0.03)',
          border: `1px solid ${report === 'recorded' ? 'rgba(16, 185, 129, 0.25)' : 'var(--border-color)'}`,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
        }}>
          {loading && <Loader2 size={14} className="spin" />}
          {loading
            ? t('results.event.sending')
            : report === 'recorded' ? t('results.event.recorded') : t('results.event.pending')}
        </p>

        {!loading && returnUrl && (
          <button
            type="button"
            onClick={() => window.location.assign(returnUrl)}
            className="cyber-button btn-primary"
            style={{ height: '46px', fontWeight: 600, fontSize: '1rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            <ArrowLeft size={16} /> {t('results.event.backButton')}
          </button>
        )}
        {!loading && syncStatus?.success && (
          <button type="button" className="cyber-button" style={{ minHeight: '44px' }} onClick={onOpenMyData}>{t('results.event.myRecord')}</button>
        )}
      </div>
    </div>
  );
}

// Shown while the save is on its way: this screen is only reached after the
// fifth system.
function fallbackSummary(telemetry) {
  const log = telemetry?.log || [];
  return { completed: true, systemsRestored: 5, systemsTotal: 5, durationSeconds: log.length ? Math.round(log.at(-1).t / 1000) : null };
}
