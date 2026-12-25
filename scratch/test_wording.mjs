// Wording rules (RESULT_RECORD_STANDARD.md section 8) over every shipped
// string in every language: the locale files, index.html and text typed
// directly into the components. No server needed.
// Run: node scratch/test_wording.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT } from '../server/records/text.js';
import { NEVER, leaves } from './lib/wording.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let failures = 0;
const check = (name, bad) => {
  if (bad.length === 0) { console.log(`PASS ${name}`); return; }
  failures += 1;
  console.log(`FAIL ${name}`);
  bad.slice(0, 20).forEach((b) => console.log(`  ${b}`));
};

// The caution and the notice name employers and say what the record is NOT;
// their fixed text is checked word for word elsewhere.
const EXEMPT = new Set(['record.caution', 'record.shortCaution', 'notice.shareLabel', 'notice.shareUnavailable', 'mydata.sharingOn', 'mydata.sharingOff']);

// Result Records (server/records/text.js) follow the same rules, plus the
// comparisons that are only allowed inside a contest.
const RECORD_NEVER = /\b(rank\w*|top|average|level of|strong|weak|good|poor|excellent|tends)\b/i;
for (const [lang, text] of Object.entries(TEXT)) {
  const strings = [...leaves(text)].filter(([k]) => k !== 'caution');
  check(`record text ${lang}: ${strings.length} strings follow the wording rules`, strings
    .filter(([, v]) => NEVER[lang].test(v) || (lang !== 'es' && NEVER.en.test(v)) || (lang === 'en' && RECORD_NEVER.test(v)))
    .map(([k, v]) => `${k}: ${v}`));
  check(`record text ${lang}: same strings and placeholders as English`, [...leaves(TEXT.en)].flatMap(([k, v]) => {
    const other = k.split('.').reduce((n, p) => n?.[p], text);
    const holes = (x) => (x.match(/\{\w+\}/g) || []).sort().join();
    return typeof other === 'string' && other.trim() && holes(other) === holes(v) ? [] : [k];
  }));
}
check('the caution is word for word the one in the standard',
  read('RESULT_RECORD_STANDARD.md').includes(`> ${TEXT.en.caution}`) ? [] : [TEXT.en.caution]);

for (const lang of Object.keys(NEVER)) {
  const strings = [...leaves(JSON.parse(read(`public/locales/${lang}/translation.json`)))];
  const bad = strings
    .filter(([k]) => !EXEMPT.has(k))
    .filter(([, v]) => NEVER[lang].test(v) || (lang !== 'es' && NEVER.en.test(v)))
    .map(([k, v]) => `${k}: ${v} [${(v.match(NEVER[lang]) || v.match(NEVER.en))[0]}]`);
  check(`locale ${lang}: ${strings.length} strings follow the wording rules`, bad);
}

{
  const html = read('index.html');
  check('index.html title and description', NEVER.en.test(html) ? [html.match(NEVER.en)[0]] : []);
}
{
  const bad = [];
  for (const f of fs.readdirSync(path.join(root, 'src/components'))) {
    read(`src/components/${f}`).split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\{\/\*)/.test(line)) return;
      const text = [...line.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map((m) => m[1]).join(' ');
      if (NEVER.en.test(text)) bad.push(`${f}:${i + 1} ${text.trim()}`);
    });
  }
  check('no such words typed into components', bad);
}
{
  // Statements that were untrue and must not come back.
  const en = JSON.stringify(JSON.parse(read('public/locales/en/translation.json')));
  const bad = ['shown once and not saved', 'no right or wrong', 'value ranking', 'social evaluation', 'Increases your score', 'Deducts 5 points']
    .filter((s) => en.toLowerCase().includes(s.toLowerCase()));
  check('withdrawn statements stay withdrawn', bad);
}
{
  const src = read('src/components/GameScene2D.jsx') + read('src/components/PuzzleHUD.jsx') + read('src/App.jsx');
  check('story choices are not recorded', ['prioritization', 'dialogue_choice', 'dialogueChoices'].filter((s) => src.includes(s)));
}

console.log(failures === 0 ? 'All wording checks passed.' : `${failures} wording check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
