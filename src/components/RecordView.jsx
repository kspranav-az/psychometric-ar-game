import React from 'react';
import { Printer } from 'lucide-react';
import '../../server/records/record.css';

// The player's own view of a stored Result Record: the same document as the
// hosted page (server/records/pages.js), with the same stylesheet. Headings
// come with the record, in the language of the run.
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => values[k]);
const Row = ({ k, v, className }) => <div className={className}><dt>{k}</dt><dd>{v}</dd></div>;
const Section = ({ title, children }) => <section><h2>{title}</h2><div>{children}</div></section>;

export default function RecordView({ view, children }) {
  const { record, headings: h } = view;
  const { session: s, conditions: c, howToRead: how } = record;
  // The stored text repeats the task, which is already on the page.
  const shows = how.shows.replace(record.task, '').trim() || how.shows;
  const hasBar = (f) => Boolean(f.outOf) && !f.context;
  const yesNo = (v) => (v ? h.yes : h.no);
  return (
    <div className="record-sheet">
      <div className="paper-row record-tools no-print">
        {children}
        <button type="button" className="cyber-button btn-primary" onClick={() => window.print()}><Printer size={15} /> {h.print}</button>
      </div>
      <article className="record" lang={s.language}>
        <header className="record-head">
          <div className="record-logo"><img src="/zetheta-logo.svg" alt="Zetheta" /></div>
          <div className="record-title"><p className="record-brand">Escape Theta</p><h1>{h.title}</h1></div>
        </header>
        <dl className="record-main">
          <Row k={h.player} v={record.player.displayName} />
          <Row k={h.date} v={new Date(s.occurredAt).toLocaleDateString(s.language, { dateStyle: 'long', timeZone: 'UTC' })} />
          <Row k={h.duration} v={fill(h.minutes, { m: Math.floor(s.durationSeconds / 60), s: s.durationSeconds % 60 })} />
          <Row k={h.mode} v={h[s.mode]} />
        </dl>
        <dl className="record-meta">
          <Row k={h.attempt} v={s.attempt} />
          <Row k={h.language} v={new Intl.DisplayNames([s.language], { type: 'language' }).of(s.language)} />
          <Row k={h.device} v={h[s.device]} />
          <Row k={h.level} v={h[`level${record.evidenceLevel}`]} />
          <Row k={h.rules} v={record.rulesVersion} />
          <Row k={h.content} v={s.contentVersion} />
          <Row k={h.recordId} v={record.recordId} className="record-id" />
        </dl>
        <Section title={h.task}><p>{record.task}</p></Section>
        {record.facts.length > 0 && (
          <Section title={h.facts}>
            <table><tbody>
              {record.facts.map((f) => (
                <tr key={f.id} className={f.context ? 'record-context' : undefined}>
                  <th scope="row" colSpan={hasBar(f) ? 1 : 2}>{f.label}</th>
                  {hasBar(f) && (
                    <td className="record-bar">
                      <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                        <rect className="track" width="100" height="6" /><rect className="fill" width={(100 * f.value) / f.outOf} height="6" />
                      </svg>
                    </td>
                  )}
                  <td>{f.outOf ? fill(h.outOf, { n: f.value, m: f.outOf }) : f.value}</td>
                </tr>
              ))}
            </tbody></table>
          </Section>
        )}
        <Section title={h.statements}>
          {record.statements.length > 0
            ? <ul>{record.statements.map((x) => <li key={x.id}>{x.text}</li>)}</ul>
            : <p>{h.noStatements}</p>}
        </Section>
        <Section title={h.conditions}>
          <dl>
            <Row k={h.interrupted} v={yesNo(c.interrupted)} />
            <Row k={h.skipped} v={c.skipped} />
            <Row k={h.timedOut} v={yesNo(c.timedOut)} />
            <Row k={h.assistanceUsed} v={yesNo(c.assistanceUsed)} />
          </dl>
          {c.notes.length > 0 && <ul>{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        </Section>
        <Section title={h.howToRead}>
          <div className="record-read">
            <div><h3>{h.shows}</h3><p>{shows}</p></div>
            <div><h3>{h.doesNotShow}</h3><p>{how.doesNotShow}</p></div>
            <p className="record-caution">{how.caution}</p>
          </div>
        </Section>
      </article>
    </div>
  );
}
