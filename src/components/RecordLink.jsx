import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link2 } from 'lucide-react';

// "Copy link" for a record. link is null while sharing is off.
export default function RecordLink({ link }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(null); // null | true | false
  if (!link) return <span className="paper-muted">{t('mydata.linkOff')}</span>;
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false));
  return (
    <>
      <button type="button" className="cyber-button" onClick={copy}><Link2 size={15} /> {t('mydata.copyLink')}</button>
      {copied === true && <span role="status">{t('mydata.linkCopied')}</span>}
      {copied === false && <a href={link} target="_blank" rel="noreferrer">{link}</a>}
    </>
  );
}
