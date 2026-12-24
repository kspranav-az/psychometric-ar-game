import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadNoticeInfo, saveConsent } from '../consent';
import LanguagePicker from './LanguagePicker';

// The notice (RESULT_RECORD_STANDARD.md §4.2 and §5): a screen of its own,
// shown before the first run and again whenever its wording version changes.
// Nothing is ticked in advance and only the first box is needed to play.
export default function NoticeScreen({ onAccepted, onCancel }) {
  const { t, i18n } = useTranslation();
  const [info, setInfo] = useState(null);
  const [adult, setAdult] = useState(null); // true | false | null = not answered
  const [recording, setRecording] = useState(false);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadNoticeInfo().then(setInfo).catch(() => setError(t('notice.error')));
  }, [t]);

  const submit = async (e) => {
    e.preventDefault();
    if (!recording || !info || busy) return;
    setBusy(true);
    setError('');
    try {
      const { consent } = await saveConsent({
        recording: true,
        shareEmployers: adult === true && share,
        adult,
        locale: i18n.language,
        noticeVersion: info.version,
      });
      onAccepted(consent);
    } catch {
      setError(t('notice.error'));
      setBusy(false);
    }
  };

  const days = info?.retentionDays ?? 365;
  return (
    <main className="paper-screen">
      <form className="paper matte-card" onSubmit={submit}>
        <div className="paper-top"><LanguagePicker /></div>
        <h1 className="heading-font">{t('notice.title')}</h1>
        <p>{t('notice.records')}</p>
        <p>{t('notice.gameSpecific')}</p>

        <h2>{t('notice.whoTitle')}</h2>
        <p>{t('notice.who')}</p>

        <fieldset>
          <legend>{t('notice.ageQuestion')}</legend>
          <div className="paper-row">
            {[[true, 'yes'], [false, 'no']].map(([value, key]) => (
              <label key={key} className="paper-choice">
                <input type="radio" name="adult" checked={adult === value}
                  onChange={() => { setAdult(value); if (!value) setShare(false); }} />
                <span>{t(`notice.${key}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <h2>{t('notice.choicesTitle')}</h2>
        <label className="paper-choice">
          <input type="checkbox" name="recording" checked={recording} onChange={(e) => setRecording(e.target.checked)} />
          <span>{t('notice.recordingLabel')} <em>{t('notice.recordingNeeded')}</em></span>
        </label>
        {adult === true ? (
          <label className="paper-choice">
            <input type="checkbox" name="share" checked={share} onChange={(e) => setShare(e.target.checked)} />
            <span>{t('notice.shareLabel')} <em>{t('notice.optional')}</em></span>
          </label>
        ) : (
          <p className="paper-muted">{t('notice.shareUnavailable')}</p>
        )}

        <p>
          {t('notice.rights')}{' '}
          {days === 365 ? t('notice.keptYear') : t('notice.keptDays', { days })}{' '}
          {t('notice.questions')} <strong>{info?.contact || t('notice.contactMissing')}</strong>
        </p>
        <p>
          {info?.privacyPolicyUrl
            ? <a href={info.privacyPolicyUrl} target="_blank" rel="noreferrer">{t('notice.privacyPolicy')}</a>
            : <span className="paper-muted">{t('notice.policyMissing')}</span>}
        </p>

        {error && <p role="alert" className="paper-error">{error}</p>}
        <div className="paper-row">
          <button type="submit" className="cyber-button btn-primary" disabled={!recording || !info || busy}>{t('notice.continue')}</button>
          <button type="button" className="cyber-button" onClick={onCancel}>{t('notice.back')}</button>
        </div>
      </form>
    </main>
  );
}
