import React from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, CheckCircle2, AlertTriangle, ArrowLeft } from 'lucide-react';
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
  const loading = !dbSyncStatus || dbSyncStatus.loading;
  const failed = !loading && !dbSyncStatus.success;

  return (
    <div className="results">
      <div className="results-top no-print">
        <div className="results-name">
          <img src="/zetheta-mark.svg" alt="" />
          <div>
            <h1 className="heading-font">{t('results.header.title')}</h1>
            <p className="results-state" role="status">
              {loading && t('results.sync.saving')}
              {!loading && !failed && <><CheckCircle2 size={15} className="ok" /> {t('results.sync.cloud')}</>}
              {failed && <>{t('results.header.profileLabel')} {telemetry?.username}</>}
              {zethetaReturnUrl && practiceLine && <span>{practiceLine}</span>}
            </p>
          </div>
        </div>
        <div className="paper-row">
          {zethetaReturnUrl && (
            <button type="button" onClick={() => window.location.assign(zethetaReturnUrl)} className="cyber-button">
              <ArrowLeft size={15} /> {t('results.practice.backButton')}
            </button>
          )}
          <button type="button" onClick={onOpenMyData} className="cyber-button">{t('mydata.title')}</button>
          <button type="button" onClick={onRestart} className="cyber-button"><RefreshCw size={15} /> {t('results.header.playAgain')}</button>
        </div>
      </div>

      {view && <RecordView view={view}><RecordLink link={view.link} /></RecordView>}
      {failed && (
        <div className="matte-card results-note" role="alert">
          <AlertTriangle size={22} /> <p>{t('results.sync.local')}</p>
        </div>
      )}
      {dbSyncStatus?.success && !view && (
        <div className="matte-card results-note">
          <AlertTriangle size={22} />
          <div><h2>{t('results.status.incompleteTitle')}</h2><p>{t('results.status.incompleteDesc')}</p></div>
        </div>
      )}

      <div className="zetheta-powered zetheta-screen-only" style={{ justifyContent: 'center', padding: '14px 0 6px' }}>
        <img src="/zetheta-mark.svg" alt="" aria-hidden="true" className="zetheta-mark" style={{ height: '24px', width: 'auto' }} />
        <div>
          <span className="zetheta-powered-caption">Powered by</span>
          <span className="zetheta-powered-word">ZETHETA</span>
        </div>
      </div>
    </div>
  );
}
