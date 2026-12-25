// Wording rules (RESULT_RECORD_STANDARD.md section 8) over every shipped
// string in every language: the locale files, index.html and text typed
// directly into the components. No server needed.
// Run: node scratch/test_wording.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT } from '../server/records/text.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// Section 8 words that can never be right in this game's own text.
export const NEVER = {
  en: /\b(cognitive\w*|neural\w*|psychometric\w*|personalit\w+|traits?|bias(es|ed)?|empath\w+|creativ\w+|emotion\w*|impuls\w+|attention|intelligen\w+|IQ|EQ|aptitude|talents?|potential|proficien\w+|skills?|abilit\w+|strengths?|weakness\w*|tendenc\w+|tends to|job-ready|readiness|hir(e|ing)|shortlist\w*|candidates?|employab\w+|recommended|percentile|above average|below average|better than|benchmark\w*|validated|scientific\w*|calibrat\w+|proven|predicts?|dossier|assessment|how you think)\b/i,
  hi: /(संज्ञानात्मक|न्यूरल|व्यक्तित्व|पूर्वाग्रह|सहानुभूति|रचनात्मक|भावनात्मक|बुद्धि|योग्यता|प्रतिभा|कौशल|क्षमता|उम्मीदवार|भर्ती|मूल्यांकन|डॉसियर|कैलिब्र|प्रमाणित|ध्यान ट्रैकिंग|कैसे सोचते)/,
  es: /(cognitiv|neuronal|psicom[eé]tric|personalidad|\brasgos?\b|sesgo|empat[ií]|empátic|creativ|emocional|impulsiv|inteligencia|aptitud|talento|competencia|habilidad|capacidad|candidat|contrataci|reclutad|percentil|validad[oa]|cient[ií]ficamente|calibra|dosier|evaluaci[oó]n|\batenci[oó]n\b|c[oó]mo piensas)/i,
  gu: /(કોગ્નિટિવ|ન્યુરલ|વ્યક્તિત્વ|પૂર્વગ્રહ|સહાનુભૂતિ|સર્જનાત્મક|ભાવનાત્મક|બુદ્ધિ|યોગ્યતા|પ્રતિભા|કૌશલ્ય|ક્ષમતા|ઉમેદવાર|ભરતી|મૂલ્યાંકન|ડોઝિયર|કેલિબ્ર|પ્રમાણિત|ધ્યાન ટ્રૅકિંગ|વિચારવાની રીત)/,
};

let failures = 0;
const check = (name, bad) => {
  if (bad.length === 0) { console.log(`PASS ${name}`); return; }
  failures += 1;
  console.log(`FAIL ${name}`);
  bad.slice(0, 20).forEach((b) => console.log(`  ${b}`));
};

export function* leaves(node, prefix = '') {
  if (typeof node === 'string') { yield [prefix, node]; return; }
  for (const [k, v] of Object.entries(node)) yield* leaves(v, prefix ? `${prefix}.${k}` : k);
}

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
