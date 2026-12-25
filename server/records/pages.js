// =============================================================================
// The hosted pages (RESULT_RECORD_STANDARD.md section 9)
//   /r/<token>          the record, while the player shares it
//   /verify/<recordId>  game, date and status, nothing else
// Plain HTML from the server: no cookies, no scripts except the print button,
// nothing loaded from elsewhere, not indexed. Consent is read on every request.
// =============================================================================
import { randomBytes } from 'crypto';
import { readFileSync } from 'fs';
import { Router } from 'express';
import { textFor, fill, TEXT } from './text.js';
import { GAME_TITLE } from './build.js';
import { linkToken, readLinkToken } from './links.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateIn = (iso, lang) => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));
const row = (k, v, cls) => `<div${cls ? ` class="${cls}"` : ''}><dt>${esc(k)}</dt><dd>${v}</dd></div>`;

const file = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const LOGO = file('./logo.svg'); // inline: the page loads nothing
const CSS = `${file('./record.css')}
:root{color-scheme:light}body{margin:0;padding:28px 16px 48px;background:#e9edf1}
.tools{max-width:860px;margin:0 auto 14px;display:flex;justify-content:flex-end}
button{min-height:44px;padding:8px 18px;border:1px solid #0b5f6e;border-radius:6px;background:#0b5f6e;color:#fff;font:600 15px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer}
button:focus-visible{outline:3px solid #16212c;outline-offset:2px}
.record.short{max-width:560px}.short>p,.short>dl{margin-top:20px}.short dl{grid-template-columns:1fr}
@media print{body{padding:0;background:#fff}.tools{display:none}}
`;

function send(res, { status, lang, title, body, print = '' }) {
  const nonce = randomBytes(16).toString('base64');
  res.status(status);
  res.set({
    'Content-Type': 'text/html; charset=utf-8',
    // no-transform: Cloudflare would otherwise add its analytics script to the page.
    'Cache-Control': 'no-store, no-transform',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  });
  res.send(`<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>${esc(title)} · ${GAME_TITLE}</title><style nonce="${nonce}">${CSS}</style></head>
<body>${print ? `<div class="tools"><button id="print" type="button">${esc(print)}</button></div>` : ''}<main class="record${print ? '' : ' short'}">${body}</main>${print ? `<script nonce="${nonce}">document.getElementById('print').addEventListener('click',()=>window.print())</script>` : ''}</body></html>`);
}

const head = (title) => `<header class="record-head"><div class="record-logo">${LOGO}</div><div class="record-title"><p class="record-brand">${GAME_TITLE}</p><h1>${esc(title)}</h1></div></header>`;

const message = (res, status, lang, title, text) => send(res, {
  status, lang, title, body: `${head(title)}<p>${esc(text)}</p>`,
});

const hasBar = (f) => Boolean(f.outOf) && !f.context;
const bar = (f) => `<td class="record-bar"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="6"/><rect class="fill" width="${(100 * f.value) / f.outOf}" height="6"/></svg></td>`;

// Order of the sections is fixed by the standard and the same in every game.
// src/components/RecordView.jsx builds the same document for the player.
function recordBody(record, { verifyUrl, contact }) {
  const { session: s, conditions: c, howToRead: how } = record;
  const h = textFor(s.language).page;
  const yesNo = (v) => esc(v ? h.yes : h.no);
  const list = (items) => `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  // The stored text repeats the task, which is already on the page.
  const shows = how.shows.replace(record.task, '').trim() || how.shows;
  const section = (title, body) => `<section><h2>${esc(title)}</h2><div>${body}</div></section>`;
  const fact = (f) => `<tr${f.context ? ' class="record-context"' : ''}><th scope="row"${hasBar(f) ? '' : ' colspan="2"'}>${esc(f.label)}</th>${hasBar(f) ? bar(f) : ''}<td>${esc(f.outOf ? fill(h.outOf, { n: f.value, m: f.outOf }) : f.value)}</td></tr>`;
  return `${head(h.title)}
<dl class="record-main">${row(h.player, esc(record.player.displayName))}${row(h.date, esc(dateIn(s.occurredAt, s.language)))}
${row(h.duration, esc(fill(h.minutes, { m: Math.floor(s.durationSeconds / 60), s: s.durationSeconds % 60 })))}${row(h.mode, esc(h[s.mode]))}</dl>
<dl class="record-meta">${row(h.attempt, s.attempt)}${row(h.language, esc(new Intl.DisplayNames([s.language], { type: 'language' }).of(s.language)))}
${row(h.device, esc(h[s.device]))}${row(h.level, esc(h[`level${record.evidenceLevel}`]))}
${row(h.rules, esc(record.rulesVersion))}${row(h.content, esc(s.contentVersion))}${row(h.recordId, esc(record.recordId), 'record-id')}</dl>
${section(h.task, `<p>${esc(record.task)}</p>`)}
${record.facts.length ? section(h.facts, `<table><tbody>${record.facts.map(fact).join('')}</tbody></table>`) : ''}
${section(h.statements, record.statements.length ? list(record.statements.map((x) => x.text)) : `<p>${esc(h.noStatements)}</p>`)}
${section(h.conditions, `<dl>${row(h.interrupted, yesNo(c.interrupted))}${row(h.skipped, c.skipped)}${row(h.timedOut, yesNo(c.timedOut))}${row(h.assistanceUsed, yesNo(c.assistanceUsed))}</dl>${c.notes.length ? list(c.notes) : ''}`)}
${section(h.howToRead, `<div class="record-read"><div><h3>${esc(h.shows)}</h3><p>${esc(shows)}</p></div><div><h3>${esc(h.doesNotShow)}</h3><p>${esc(how.doesNotShow)}</p></div><p class="record-caution">${esc(how.caution)}</p></div>`)}
<footer><p>${esc(h.sharing)}</p><p>${esc(h.verify)}: <a href="${esc(verifyUrl)}">${esc(verifyUrl)}</a></p>${contact ? `<p>${esc(h.contact)}: ${esc(contact)}</p>` : ''}</footer>`;
}

export function createRecordPages({ getPool, consents, secret, retentionDays, contact, baseUrl, logger = console }) {
  const base = String(baseUrl).replace(/\/+$/, '');
  const links = {
    reportUrl: (recordId) => `${base}/r/${linkToken(recordId, secret)}`,
    verifyUrl: (recordId) => `${base}/verify/${recordId}`,
  };
  const visitorLanguage = (req) => req.acceptsLanguages(...Object.keys(TEXT)) || 'en';

  async function load(recordId) {
    const pool = getPool();
    if (!pool) throw new Error('Storage unavailable.');
    const { rows } = await pool.query(
      `SELECT player_id, record, created_at < now() - make_interval(days => $2) AS expired
         FROM result_records WHERE record_id = $1`, [recordId, retentionDays]);
    if (!rows[0]) return null;
    const consent = await consents.state(rows[0].player_id);
    return { record: rows[0].record, shared: consent.shareEmployers && !rows[0].expired, ageBand: consent.ageBand };
  }

  const guard = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      logger.error(`Record page failed: ${err.message}`);
      const h = textFor(visitorLanguage(req)).page;
      message(res, 503, visitorLanguage(req), h.title, h.unavailable);
    }
  };

  const router = Router();
  router.get('/r/:token', guard(async (req, res) => {
    const lang = visitorLanguage(req);
    const h = textFor(lang).page;
    const recordId = readLinkToken(req.params.token, secret);
    if (!recordId) return message(res, 404, lang, h.notFoundTitle, h.notFoundText);
    const found = await load(recordId);
    // Signed by us, so the record existed: sharing is off, or it was deleted.
    if (!found?.shared) return message(res, 410, lang, h.withdrawnTitle, h.withdrawnText);
    const { record } = found;
    return send(res, {
      status: 200, lang: record.session.language, title: textFor(record.session.language).page.title, print: textFor(record.session.language).page.print,
      body: recordBody(record, { verifyUrl: links.verifyUrl(recordId), contact }),
    });
  }));

  router.get('/verify/:recordId', guard(async (req, res) => {
    const lang = visitorLanguage(req);
    const h = textFor(lang).page;
    const found = await load(req.params.recordId);
    // A record that could never be shared (under 18, age not given) is not confirmed to exist.
    const status = found?.shared ? 'valid' : found && found.ageBand === 'adult' ? 'withdrawn' : 'notFound';
    send(res, {
      status: status === 'notFound' ? 404 : 200, lang, title: h.verifyTitle,
      body: `${head(h.verifyTitle)}<dl>${row(h.game, GAME_TITLE)}${status === 'notFound' ? '' : row(h.date, esc(dateIn(found.record.session.occurredAt, lang)))}${row(h.status, `<strong>${esc(h[status])}</strong>`)}</dl>`,
    });
  }));

  return { router, links };
}
