import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Download, FileText, Trash2 } from 'lucide-react';
import { loadMyData, setSharing, deleteMyData } from '../consent';
import { deleteOldCopies } from '../saveRun';
import { formatDuration } from '../session';
import RecordView from './RecordView';
import RecordLink from './RecordLink';

// "My data" (RESULT_RECORD_STANDARD.md §6): view, download, change sharing,
// delete. Works for signed-in players and for guests on the same device.
export default function MyData({ onBack, onDeleted, onAnswerAgain }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const [openId, setOpenId] = useState(null); // record on screen

  const reload = useCallback(() => loadMyData().then(setData).catch(() => setError(t('mydata.error'))), [t]);
  useEffect(() => { reload(); }, [reload]);

  const act = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch { setError(t('mydata.error')); }
    setBusy(false);
  };

  const date = (d) => (d ? new Date(d).toLocaleString(i18n.language) : '—');
  const consent = data?.consent;

  const open = data?.runs.find((r) => r.record && r.record.record.recordId === openId)?.record;
  if (open) {
    return (
      <main className="paper-screen record-screen">
        <div className="paper-row no-print">
          <button type="button" className="cyber-button" onClick={() => setOpenId(null)}><ArrowLeft size={15} /> {t('mydata.back')}</button>
        </div>
        <RecordView view={open}><RecordLink link={open.link} /></RecordView>
      </main>
    );
  }

  return (
    <main className="paper-screen">
      <div className="paper matte-card">
        <div className="paper-row">
          <button type="button" className="cyber-button" onClick={onBack}><ArrowLeft size={15} /> {t('mydata.back')}</button>
        </div>
        <h1 className="heading-font">{t('mydata.title')}</h1>
        {error && <p role="alert" className="paper-error">{error}</p>}
        {!data && !error && <p className="paper-muted">{t('mydata.loading')}</p>}

        {data && (
          <>
            <p>
              {t('mydata.name')} <strong>{data.player.name}</strong><br />
              {data.player.email && <>{t('mydata.email')} <strong>{data.player.email}</strong><br /></>}
              {t('mydata.handle')} <strong>{data.player.handle}</strong>
            </p>

            <h2>{t('mydata.sharingTitle')}</h2>
            <p>{consent.shareEmployers ? t('mydata.sharingOn') : t('mydata.sharingOff')}</p>
            <div className="paper-row">
              {consent.shareAvailable && (
                <button type="button" className="cyber-button" disabled={busy}
                  onClick={() => act(async () => { await setSharing(!consent.shareEmployers, i18n.language); await reload(); })}>
                  {consent.shareEmployers ? t('mydata.turnOff') : t('mydata.turnOn')}
                </button>
              )}
              <button type="button" className="cyber-button" onClick={onAnswerAgain}>{t('mydata.answerAgain')}</button>
            </div>

            <h2>{t('mydata.historyTitle')}</h2>
            {data.consentHistory.length === 0 ? <p className="paper-muted">{t('mydata.noHistory')}</p> : (
              <ul className="paper-list">
                {data.consentHistory.map((c, i) => (
                  <li key={i}>
                    {date(c.recorded_at)} · {t('mydata.version')} {c.notice_version} · {t(`mydata.age.${c.age_band}`)} · {c.share_employers ? t('mydata.sharedYes') : t('mydata.sharedNo')} · {t(`mydata.source.${c.source}`)}
                  </li>
                ))}
              </ul>
            )}

            <h2>{t('mydata.runsTitle')}</h2>
            {data.runs.length === 0 ? <p className="paper-muted">{t('mydata.noRuns')}</p> : (
              <ul className="paper-list">
                {data.runs.map((r) => (
                  <li key={`${r.mode}-${r.id}`}>
                    <strong>{r.mode === 'contest' ? (r.event || t('mydata.contest')) : t('mydata.practice')}</strong>
                    {' · '}{date(r.date)}{' · '}{formatDuration(r.durationSeconds)}{' · '}
                    {r.completed ? t('mydata.completed') : t('mydata.notCompleted')}
                    {r.record && (
                      <div className="paper-row" style={{ marginTop: '8px' }}>
                        <button type="button" className="cyber-button" onClick={() => { setOpenId(r.record.record.recordId); window.scrollTo(0, 0); }}><FileText size={15} /> {t('mydata.openRecord')}</button>
                        <RecordLink link={r.record.link} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <h2>{t('mydata.copyTitle')}</h2>
            <div className="paper-row">
              <a className="cyber-button" href="/api/my-data/download" download><Download size={15} /> {t('mydata.download')}</a>
              {!confirming && (
                <button type="button" className="cyber-button btn-pink" onClick={() => setConfirming(true)}><Trash2 size={15} /> {t('mydata.delete')}</button>
              )}
            </div>
            {confirming && (
              <div className="paper-confirm" role="alertdialog" aria-label={t('mydata.delete')}>
                <p>{data.player.guest ? t('mydata.confirmGuest') : t('mydata.confirmAccount')}</p>
                <p>{t('mydata.confirmPlatforms')}</p>
                <div className="paper-row">
                  <button type="button" className="cyber-button btn-pink" disabled={busy}
                    onClick={() => act(async () => { await deleteMyData(); deleteOldCopies(data.player.name); onDeleted(); })}>
                    {t('mydata.confirmDelete')}
                  </button>
                  <button type="button" className="cyber-button" onClick={() => setConfirming(false)}>{t('mydata.keep')}</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
