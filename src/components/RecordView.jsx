import React from 'react';
import { Printer } from 'lucide-react';

// The player's own view of a stored Result Record: the same content in the same
// order as the hosted page (server/records/pages.js). Headings come with the
// record, in the language of the run.
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => values[k]);

export default function RecordView({ view, children }) {
  const { record, headings: h } = view;
  const { session: s, conditions: c, howToRead: how } = record;
  const yesNo = (v) => (v ? h.yes : h.no);
  const Row = ({ k, v }) => <div><dt>{k}</dt><dd>{v}</dd></div>;
  return (
    <article className="record matte-card" lang={s.language}>
      <p className="record-brand">Escape Theta</p>
      <h1 className="heading-font">{h.title}</h1>
      <dl>
        <Row k={h.player} v={record.player.displayName} />
        <Row k={h.date} v={new Date(s.occurredAt).toLocaleDateString(s.language, { dateStyle: 'long', timeZone: 'UTC' })} />
        <Row k={h.duration} v={fill(h.minutes, { m: Math.floor(s.durationSeconds / 60), s: s.durationSeconds % 60 })} />
        <Row k={h.mode} v={h[s.mode]} />
        <Row k={h.attempt} v={s.attempt} />
        <Row k={h.language} v={new Intl.DisplayNames([s.language], { type: 'language' }).of(s.language)} />
        <Row k={h.device} v={h[s.device]} />
        <Row k={h.level} v={h[`level${record.evidenceLevel}`]} />
        <Row k={h.rules} v={record.rulesVersion} />
        <Row k={h.content} v={s.contentVersion} />
        <Row k={h.recordId} v={record.recordId} />
      </dl>
      <h2>{h.task}</h2>
      <p>{record.task}</p>
      {record.facts.length > 0 && (
        <>
          <h2>{h.facts}</h2>
          <table><tbody>
            {record.facts.map((f) => (
              <tr key={f.id}><th scope="row">{f.label}</th><td>{f.outOf ? fill(h.outOf, { n: f.value, m: f.outOf }) : f.value}</td></tr>
            ))}
          </tbody></table>
        </>
      )}
      <h2>{h.statements}</h2>
      {record.statements.length > 0
        ? <ul>{record.statements.map((x) => <li key={x.id}>{x.text}</li>)}</ul>
        : <p>{h.noStatements}</p>}
      <h2>{h.conditions}</h2>
      <dl>
        <Row k={h.interrupted} v={yesNo(c.interrupted)} />
        <Row k={h.skipped} v={c.skipped} />
        <Row k={h.timedOut} v={yesNo(c.timedOut)} />
        <Row k={h.assistanceUsed} v={yesNo(c.assistanceUsed)} />
      </dl>
      {c.notes.length > 0 && <ul>{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <h2>{h.howToRead}</h2>
      <h3>{h.shows}</h3>
      <p>{how.shows}</p>
      <h3>{h.doesNotShow}</h3>
      <p>{how.doesNotShow}</p>
      <p className="record-caution">{how.caution}</p>
      <div className="paper-row no-print">
        <button type="button" className="cyber-button" onClick={() => window.print()}><Printer size={15} /> {h.print}</button>
        {children}
      </div>
    </article>
  );
}
