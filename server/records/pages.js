// =============================================================================
// The hosted pages (RESULT_RECORD_STANDARD.md section 9)
//   /r/<token>          the record, while the player shares it
//   /verify/<recordId>  game, date and status, nothing else
// Plain HTML from the server: no cookies, no scripts except the print button,
// nothing loaded from elsewhere, not indexed. Consent is read on every request.
// =============================================================================
import { randomBytes } from 'crypto';
import { Router } from 'express';
import { textFor, fill, TEXT } from './text.js';
import { GAME_TITLE } from './build.js';
import { linkToken, readLinkToken } from './links.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateIn = (iso, lang) => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));
const row = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`;

const CSS = `
:root{color-scheme:light}*{box-sizing:border-box}
body{margin:0;background:#eef1f4;color:#15202b;font:16px/1.55 system-ui,-apple-system,"Segoe UI","Noto Sans","Noto Sans Devanagari","Noto Sans Gujarati",sans-serif}
main{max-width:800px;margin:24px auto;padding:clamp(20px,5vw,44px);background:#fff;border:1px solid #d5dce3;border-radius:10px;overflow-wrap:anywhere}
.brand{margin:0;color:#0b6b7a;font-weight:600}h1{margin:2px 0 18px;font-size:1.8rem;line-height:1.2}
h2{margin:28px 0 8px;font-size:1.08rem;border-bottom:1px solid #d5dce3;padding-bottom:6px}h3{margin:14px 0 2px;font-size:.95rem}p{margin:6px 0}
dl{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px 24px}dt{color:#526170;font-size:.85rem}dd{margin:0}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #e5eaef;font-weight:400}td{text-align:right;font-weight:600;white-space:nowrap}
ul{margin:6px 0;padding-left:20px}.caution{border-left:4px solid #b7791f;background:#fdf8ec;padding:10px 14px;margin-top:14px}
footer{margin-top:30px;padding-top:12px;border-top:1px solid #d5dce3;font-size:.9rem;color:#3c4a57}a{color:#0b6b7a}
button{margin-top:12px;min-height:44px;padding:8px 18px;border:1px solid #0b6b7a;border-radius:8px;background:#fff;color:#0b6b7a;font:inherit;font-weight:600;cursor:pointer}
@media print{@page{margin:16mm}body{background:#fff;font-size:11pt}main{margin:0;padding:0;border:0;max-width:none}button{display:none}h2,h3{break-after:avoid}tr,.caution,li{break-inside:avoid}.caution{background:none}}
`;

function send(res, { status, lang, title, body, print = false }) {
  const nonce = randomBytes(16).toString('base64');
  res.status(status);
  res.set({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  });
  res.send(`<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>${esc(title)} · ${GAME_TITLE}</title><style nonce="${nonce}">${CSS}</style></head>
<body><main>${body}</main>${print ? `<script nonce="${nonce}">document.getElementById('print').addEventListener('click',()=>window.print())</script>` : ''}</body></html>`);
}

const message = (res, status, lang, title, text) => send(res, {
  status, lang, title, body: `<p class="brand">${GAME_TITLE}</p><h1>${esc(title)}</h1><p>${esc(text)}</p>`,
});

// Order of the sections is fixed by the standard and the same in every game.
function recordBody(record, { verifyUrl, contact }) {
  const { session: s, conditions: c, howToRead: how } = record;
  const h = textFor(s.language).page;
  const yesNo = (v) => esc(v ? h.yes : h.no);
  const list = (items) => `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return `<header><p class="brand">${GAME_TITLE}</p><h1>${esc(h.title)}</h1><dl>
${row(h.player, esc(record.player.displayName))}${row(h.date, esc(dateIn(s.occurredAt, s.language)))}
${row(h.duration, esc(fill(h.minutes, { m: Math.floor(s.durationSeconds / 60), s: s.durationSeconds % 60 })))}${row(h.mode, esc(h[s.mode]))}
${row(h.attempt, s.attempt)}${row(h.language, esc(new Intl.DisplayNames([s.language], { type: 'language' }).of(s.language)))}
${row(h.device, esc(h[s.device]))}${row(h.level, esc(h[`level${record.evidenceLevel}`]))}
${row(h.rules, esc(record.rulesVersion))}${row(h.content, esc(s.contentVersion))}${row(h.recordId, esc(record.recordId))}</dl></header>
<section><h2>${esc(h.task)}</h2><p>${esc(record.task)}</p></section>
${record.facts.length ? `<section><h2>${esc(h.facts)}</h2><table><tbody>${record.facts.map((f) => `<tr><th scope="row">${esc(f.label)}</th><td>${esc(f.outOf ? fill(h.outOf, { n: f.value, m: f.outOf }) : f.value)}</td></tr>`).join('')}</tbody></table></section>` : ''}
<section><h2>${esc(h.statements)}</h2>${record.statements.length ? list(record.statements.map((x) => x.text)) : `<p>${esc(h.noStatements)}</p>`}</section>
<section><h2>${esc(h.conditions)}</h2><dl>${row(h.interrupted, yesNo(c.interrupted))}${row(h.skipped, c.skipped)}${row(h.timedOut, yesNo(c.timedOut))}${row(h.assistanceUsed, yesNo(c.assistanceUsed))}</dl>${c.notes.length ? list(c.notes) : ''}</section>
<section><h2>${esc(h.howToRead)}</h2><h3>${esc(h.shows)}</h3><p>${esc(how.shows)}</p><h3>${esc(h.doesNotShow)}</h3><p>${esc(how.doesNotShow)}</p><p class="caution">${esc(how.caution)}</p></section>
<footer><p>${esc(h.sharing)}</p><p>${esc(h.verify)}: <a href="${esc(verifyUrl)}">${esc(verifyUrl)}</a></p>${contact ? `<p>${esc(h.contact)}: ${esc(contact)}</p>` : ''}<button id="print" type="button">${esc(h.print)}</button></footer>`;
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
      status: 200, lang: record.session.language, title: textFor(record.session.language).page.title, print: true,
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
      body: `<h1>${esc(h.verifyTitle)}</h1><dl>${row(h.game, GAME_TITLE)}${status === 'notFound' ? '' : row(h.date, esc(dateIn(found.record.session.occurredAt, lang)))}${row(h.status, `<strong>${esc(h[status])}</strong>`)}</dl>`,
    });
  }));

  return { router, links };
}
