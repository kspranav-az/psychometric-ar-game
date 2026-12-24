import React from 'react';
import { useTranslation } from 'react-i18next';

export default function LanguagePicker() {
  const { t, i18n } = useTranslation();
  return (
    <select className="paper-select" aria-label={t('welcome.language.label')}
      value={i18n.language} onChange={(e) => i18n.changeLanguage(e.target.value)}>
      {['en', 'hi', 'es', 'gu'].map((code) => <option key={code} value={code}>{t(`welcome.language.${code}`)}</option>)}
    </select>
  );
}
