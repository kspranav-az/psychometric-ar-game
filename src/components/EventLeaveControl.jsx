import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LogOut } from 'lucide-react';

// "Leave and go back to Zeckathon" (RETURN_FLOW… A4). Asks for confirmation,
// then POST /api/events/leave — the server marks the run abandoned, frees the
// one-live-run lock and ends the session — and opens the server-given return
// URL in the same tab. `variant="floating"` pins it to the corner during play.
export default function EventLeaveControl({ fallbackReturnUrl, variant = 'floating' }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState(null);

  const leave = async () => {
    setLeaving(true);
    setError(null);
    try {
      const res = await fetch('/api/events/leave', { method: 'POST', credentials: 'include' });
      const data = res.ok ? await res.json() : null;
      const target = data?.returnUrl || fallbackReturnUrl;
      if (!target) throw new Error('no return url');
      window.location.assign(target);
    } catch {
      setLeaving(false);
      setError(t('hud.eventLeave.error'));
    }
  };

  const trigger = (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      className="cyber-button"
      style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', padding: '8px 12px' }}
    >
      <LogOut size={14} /> {t('hud.eventLeave.button')}
    </button>
  );

  return (
    <>
      {variant === 'floating'
        ? <div style={{ position: 'fixed', left: '16px', bottom: '16px', zIndex: 60 }}>{trigger}</div>
        : trigger}

      {confirming && (
        <div role="dialog" aria-modal="true" aria-labelledby="event-leave-title" style={{
          position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.65)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
        }}>
          <div className="matte-card" style={{
            maxWidth: '420px', width: '100%', padding: '24px', background: 'var(--bg-card)',
            display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left',
          }}>
            <h2 id="event-leave-title" className="heading-font" style={{ margin: 0, fontSize: '1.2rem', color: '#fafafa' }}>
              {t('hud.eventLeave.confirmTitle')}
            </h2>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              {t('hud.eventLeave.confirmBody')}
            </p>
            {error && <p style={{ margin: 0, color: 'var(--accent-red)', fontSize: '0.85rem' }}>{error}</p>}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button type="button" className="cyber-button" disabled={leaving} onClick={() => setConfirming(false)}>
                {t('hud.eventLeave.cancel')}
              </button>
              <button type="button" className="cyber-button btn-pink" disabled={leaving} onClick={leave}>
                {leaving ? t('hud.eventLeave.leaving') : t('hud.eventLeave.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
