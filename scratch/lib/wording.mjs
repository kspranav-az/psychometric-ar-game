// Words no text of this game may contain, and a walk over all strings of a JSON tree.
// Section 8 words that can never be right in this game's own text.
export const NEVER = {
  en: /\b(cognitive\w*|neural\w*|psychometric\w*|personalit\w+|traits?|bias(es|ed)?|empath\w+|creativ\w+|emotion\w*|impuls\w+|attention|intelligen\w+|IQ|EQ|aptitude|talents?|potential|proficien\w+|skills?|abilit\w+|strengths?|weakness\w*|tendenc\w+|tends to|job-ready|readiness|hir(e|ing)|shortlist\w*|candidates?|employab\w+|recommended|percentile|above average|below average|better than|benchmark\w*|validated|scientific\w*|calibrat\w+|proven|predicts?|dossier|assessment|how you think)\b/i,
  hi: /(संज्ञानात्मक|न्यूरल|व्यक्तित्व|पूर्वाग्रह|सहानुभूति|रचनात्मक|भावनात्मक|बुद्धि|योग्यता|प्रतिभा|कौशल|क्षमता|उम्मीदवार|भर्ती|मूल्यांकन|डॉसियर|कैलिब्र|प्रमाणित|ध्यान ट्रैकिंग|कैसे सोचते)/,
  es: /(cognitiv|neuronal|psicom[eé]tric|personalidad|\brasgos?\b|sesgo|empat[ií]|empátic|creativ|emocional|impulsiv|inteligencia|aptitud|talento|competencia|habilidad|capacidad|candidat|contrataci|reclutad|percentil|validad[oa]|cient[ií]ficamente|calibra|dosier|evaluaci[oó]n|\batenci[oó]n\b|c[oó]mo piensas)/i,
  gu: /(કોગ્નિટિવ|ન્યુરલ|વ્યક્તિત્વ|પૂર્વગ્રહ|સહાનુભૂતિ|સર્જનાત્મક|ભાવનાત્મક|બુદ્ધિ|યોગ્યતા|પ્રતિભા|કૌશલ્ય|ક્ષમતા|ઉમેદવાર|ભરતી|મૂલ્યાંકન|ડોઝિયર|કેલિબ્ર|પ્રમાણિત|ધ્યાન ટ્રૅકિંગ|વિચારવાની રીત)/,
};

export function* leaves(node, prefix = '') {
  if (typeof node === 'string') { yield [prefix, node]; return; }
  for (const [k, v] of Object.entries(node)) yield* leaves(v, prefix ? `${prefix}.${k}` : k);
}
