import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Database, AlertTriangle, ArrowLeft } from 'lucide-react';
import confetti from 'canvas-confetti';
import RecordView from './RecordView';
import RecordLink from './RecordLink';

// The end of a practice run: the player's view of the stored Result Record.

export default function ResultsDashboard({ telemetry, dbSyncStatus, onRestart, session, onOpenMyData }) {
  const { t } = useTranslation();
  // "Back to ZeTheta" (RETURN_FLOW… A6): ZeTheta sign-in sessions only, shown
  // once the save has answered. The server gives the URL; if the save failed
  // the session's own link is used. Guests / local players see nothing.
  const practice = dbSyncStatus?.practice || null;
  const zethetaReturnUrl = session?.origin === 'zetheta' && dbSyncStatus && !dbSyncStatus.loading
    ? (practice?.returnUrl || session.returnUrl || null)
    : null;
  const practiceLine = practice?.report === 'recorded' ? t('results.practice.recorded')
    : practice?.report === 'pending' || practice?.report === 'failed' ? t('results.practice.pending')
      : null;
  const view = dbSyncStatus?.record || null;
  const complete = dbSyncStatus?.result?.completed === true;

  useEffect(() => {
    if (!complete) return;
    const duration = 2.5 * 1000;
    const animationEnd = Date.now() + duration;
    const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 100 };

    const randomInRange = (min, max) => Math.random() * (max - min) + min;

    const interval = setInterval(() => {
      const timeLeft = animationEnd - Date.now();
      if (timeLeft <= 0) return clearInterval(interval);
      const particleCount = 50 * (timeLeft / duration);
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } });
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } });
    }, 250);

    return () => clearInterval(interval);
  }, [complete]);

  return (
    <div className="results-scale" style={{
      minHeight: '100vh',
      padding: '40px 24px',
      position: 'relative',
      zIndex: 2,
      display: 'flex',
      flexDirection: 'column',
      gap: '30px',
      maxWidth: '1120px',
      width: '100%',
      margin: '0 auto',
      background: '#0B0D10'
    }}>
      {/* 1. REPORT HEADER */}
      <div className="no-print" style={{
        display: 'flex',
        flexWrap: 'wrap', // narrow screens: action buttons drop below the title instead of off-screen
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '24px',
        borderBottom: '1px solid var(--border-color)',
        paddingBottom: '20px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'left', flex: '1 1 260px', minWidth: 0 }}>
          <img
            src="/zetheta-mark.svg"
            alt="Zetheta"
            className="zetheta-mark zetheta-mark-subtle no-print"
            style={{ height: '38px', width: 'auto', display: 'block' }}
          />
          <div>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', fontFamily: 'var(--font-title)' }}>
              {t('results.header.badge')}
            </span>
            <h1 className="heading-font" style={{ fontSize: '1.85rem', fontWeight: 700, color: '#fafafa', marginTop: '4px' }}>
              {t('results.header.title')}
            </h1>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('results.header.profileLabel')} <strong style={{ color: '#fafafa' }}>{telemetry?.username}</strong>
              {dbSyncStatus?.id && <> • {t('results.referenceIdPrefix')}{dbSyncStatus.id}</>}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: '10px' }}>
            {zethetaReturnUrl && (
              <button onClick={() => window.location.assign(zethetaReturnUrl)} className="cyber-button" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <ArrowLeft size={15} /> {t('results.practice.backButton')}
              </button>
            )}
            <button onClick={onOpenMyData} className="cyber-button">{t('mydata.title')}</button>
            <button onClick={onRestart} className="cyber-button btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <RefreshCw size={15} /> {t('results.header.playAgain')}
            </button>
          </div>
          {zethetaReturnUrl && practiceLine && (
            <span role="status" style={{ fontSize: '0.78rem', color: practice.report === 'recorded' ? 'var(--accent-green)' : 'var(--text-muted)' }}>
              {practiceLine}
            </span>
          )}
        </div>
      </div>

      {/* 2. THE RECORD */}
      {view && <RecordView view={view}><RecordLink link={view.link} /></RecordView>}
      {dbSyncStatus?.success && !view && (
        <div className="matte-card animate-fade-in" style={{ padding: '30px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '1.2rem', color: 'var(--accent-yellow)', margin: 0 }}>
            <AlertTriangle size={22} /> {t('results.status.incompleteTitle')}
          </h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: 0 }}>{t('results.status.incompleteDesc')}</p>
        </div>
      )}

      {/* 3. SAVE STATUS */}
      <div className="matte-card no-print" style={{ padding: '18px 30px', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{
          fontSize: '0.82rem',
          padding: '6px 12px',
          borderRadius: '6px',
          background: 'rgba(16, 185, 129, 0.05)',
          border: '1px solid rgba(16, 185, 129, 0.2)',
          color: 'var(--accent-green)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 500
        }}>
          <Database size={14} />
          <span>
            {dbSyncStatus?.loading
              ? t('results.sync.saving')
              : dbSyncStatus?.success
                  ? t('results.sync.cloud')
                  : t('results.sync.local')}
          </span>
        </div>
      </div>

      {/* 4. POWERED BY FOOTER */}
      <div className="zetheta-powered zetheta-screen-only" style={{
        justifyContent: 'center',
        padding: '22px 0 6px',
        borderTop: '1px solid var(--border-color)',
        marginTop: '8px'
      }}>
        <img
          src="/zetheta-mark.svg"
          alt=""
          aria-hidden="true"
          className="zetheta-mark"
          style={{ height: '24px', width: 'auto' }}
        />
        <div>
          <span className="zetheta-powered-caption">Powered by</span>
          <span className="zetheta-powered-word">ZETHETA</span>
        </div>
      </div>

      {/* Print-only footer: official full-color lockup on white paper */}
      <div className="zetheta-print-only" style={{
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 0 8px',
        borderTop: '1px solid #dddddd',
        marginTop: '16px',
        gap: '8px'
      }}>
        <img
          src="/zetheta-logo.svg"
          alt="Zetheta"
          style={{ height: '30px', width: 'auto' }}
        />
      </div>
    </div>
  );
}
