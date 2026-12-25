import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Database, Star, AlertTriangle, CheckCircle2, Gamepad2, MessagesSquare, ArrowLeft } from 'lucide-react';
import confetti from 'canvas-confetti';

export default function ResultsDashboard({ telemetry, result, dbSyncStatus, onRestart, session, onOpenMyData }) {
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
  const complete = result?.completed === true;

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

  const moduleDisplayNames = {
    patternTask: t('results.phases.phase1'),      // P2 Pattern Core
    matchingTask: t('results.phases.phase2'), // P4 Memory Vault
    trackingTask: t('results.phases.phase5')   // P5 Signal Tracker
  };

  const missingModules = complete ? [] : [
    result?.patternTask == null && moduleDisplayNames.patternTask,
    result?.matchingTask == null && moduleDisplayNames.matchingTask,
    result?.trackingTask == null && moduleDisplayNames.trackingTask
  ].filter(Boolean);

  const scoreCards = [
    {
      key: 'patternReasoning',
      icon: <Star size={22} style={{ color: 'var(--accent-cyan)' }} />,
      score: result?.patternTask,
      label: t('results.modules.patternReasoning.label'),
      desc: t('results.modules.patternReasoning.desc')
    },
    {
      key: 'memoryEfficiency',
      icon: <Database size={22} style={{ color: 'var(--accent-green)' }} />,
      score: result?.matchingTask,
      label: t('results.modules.memoryEfficiency.label'),
      desc: t('results.modules.memoryEfficiency.desc')
    },
    {
      key: 'attention',
      icon: <CheckCircle2 size={22} style={{ color: 'var(--accent-purple)' }} />,
      score: result?.trackingTask,
      label: t('results.modules.attention.label'),
      desc: t('results.modules.attention.desc')
    }
  ];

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

      {/* 2. STATUS + SCORES */}
      {dbSyncStatus?.loading || (!result && !dbSyncStatus?.success) ? null : complete ? (
        <>
          <div className="matte-card animate-fade-in" style={{
            padding: '24px 30px',
            background: 'var(--bg-card)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }}>
            <CheckCircle2 size={22} style={{ color: 'var(--accent-green)' }} />
            <h3 style={{ fontSize: '1.3rem', color: '#fafafa', margin: 0 }}>
              {t('results.status.completeTitle')}
            </h3>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '24px',
            width: '100%'
          }}>
            {scoreCards.map(card => (
              <div key={card.key} className="matte-card outline-hover-cyan" style={{
                padding: '26px',
                background: 'var(--bg-card)',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {card.icon}
                  <h4 style={{ fontSize: '1.02rem', color: '#fafafa', fontWeight: 600, fontFamily: 'var(--font-title)', margin: 0 }}>
                    {card.label}
                  </h4>
                </div>
                <span style={{
                  fontSize: '2.6rem',
                  fontWeight: 800,
                  fontFamily: 'var(--font-title)',
                  color: '#00e5ff',
                  lineHeight: 1
                }}>
                  {Math.round((card.score ?? 0) * 100)}%
                </span>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: '1.5', margin: 0 }}>
                  {card.desc}
                </p>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="matte-card animate-fade-in" style={{
          padding: '30px',
          background: 'var(--bg-card)',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <AlertTriangle size={24} style={{ color: 'var(--accent-yellow)' }} />
            <h3 style={{ fontSize: '1.4rem', color: 'var(--accent-yellow)', margin: 0, fontFamily: 'var(--font-title)', letterSpacing: '1px' }}>
              {t('results.status.incompleteTitle')}
            </h3>
          </div>
          {missingModules.length > 0 && (
            <p style={{ fontSize: '0.95rem', color: '#fafafa', margin: 0 }}>
              {t('results.status.missingModules', { modules: missingModules.join(', ') })}
            </p>
          )}
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: '1.5', margin: 0 }}>
            {t('results.status.incompleteDesc')}
          </p>
        </div>
      )}

      {/* 3. ENGAGEMENT MODULES (NOT SCORED) */}
      <div className="matte-card" style={{ padding: '24px 30px', textAlign: 'left' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '15px' }}>
          {t('results.modules.engagementTitle')}
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '14px 16px',
            background: 'var(--bg-dark)',
            borderRadius: '6px',
            border: '1px solid var(--border-color)'
          }}>
            <Gamepad2 size={18} style={{ color: 'var(--text-muted)' }} />
            <span style={{ fontSize: '0.9rem', color: '#fafafa', fontWeight: 600 }}>{t('results.phases.phase4')}</span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', marginLeft: 'auto' }}>
              {t('results.modules.engagementNotScored')}
            </span>
          </div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '14px 16px',
            background: 'var(--bg-dark)',
            borderRadius: '6px',
            border: '1px solid var(--border-color)'
          }}>
            <MessagesSquare size={18} style={{ color: 'var(--text-muted)' }} />
            <span style={{ fontSize: '0.9rem', color: '#fafafa', fontWeight: 600 }}>{t('results.phases.phase3')}</span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', marginLeft: 'auto' }}>
              {t('results.modules.engagementNotScored')}
            </span>
          </div>
        </div>
      </div>

      {/* 4. SAVE STATUS */}
      <div className="matte-card" style={{ padding: '18px 30px', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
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

      {/* 5. POWERED BY FOOTER */}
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

      {/* Printable CSS style sheet */}
      <style>{`
        @media print {
          body {
            background: #ffffff !important;
            color: #000000 !important;
          }
          .no-print {
            display: none !important;
          }
          .zetheta-screen-only {
            display: none !important;
          }
          .zetheta-print-only {
            display: flex !important;
          }
          .matte-card {
            border: 1px solid #cccccc !important;
            background: #ffffff !important;
            boxShadow: none !important;
            color: #000000 !important;
          }
          svg text {
            fill: #000000 !important;
          }
          svg path {
            stroke: #333333 !important;
          }
          circle {
            stroke: #333333 !important;
            fill: #ffffff !important;
          }
          span, p, h1, h2, h3, h4, li {
            color: #000000 !important;
          }
        }
      `}</style>
    </div>
  );
}
