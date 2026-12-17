import { assessCrs, CRS_RULES, EDUCATION, emptyCrsAnswers, type CrsAnswers, type Education, type WorkYears } from './crs';
import { ABILITIES, BENCHMARKS, emptyLanguage, type Benchmark, type LanguageAnswer } from './crs-language';

const IRCC = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada';
const EE = IRCC + '/express-entry';
const ATLANTIC = IRCC + '/atlantic-immigration';
const PILOTS = IRCC + '/rural-franco-pilots';
const RCIP = PILOTS + '/rural-immigration/eligibility';
const FCIP = PILOTS + '/franco-immigration/eligibility';
export const CHECKED = '2026-12-15';
const RURAL = PILOTS + '/rural-immigration-program';
export const RURAL_TRANSITION = RURAL + '.html';
export const RURAL_EMPLOYERS = RURAL + '/job-offer.html';
export const reviewedOn = (id: RouteId) => id === 'rural-program' ? '2026-12-17' : CHECKED;
export const ROUTES = {
  'express-entry-fswp': 'Federal Skilled Worker Program',
  'express-entry-cec': 'Canadian Experience Class',
  'express-entry-fstp': 'Federal Skilled Trades Program',
  aip: 'Atlantic Immigration Program',
  'rural-program': 'Rural Community Immigration Program · 2027',
  rcip: 'Rural Community Immigration Pilot',
  fcip: 'Francophone Community Immigration Pilot',
} as const;
export type RouteId = keyof typeof ROUTES;
export const isRoute = (id: string | null): id is RouteId => id !== null && Object.hasOwn(ROUTES, id);

const OFFERS = ['none', 'other', 'aip', 'rural-program', 'rcip', 'fcip'] as const;
export interface Candidate {
  age: number | null;
  education: Education | null;
  noc: string | null;
  english: Benchmark | null;
  french: Benchmark | null;
  partner: boolean | null;
  canadianYears: WorkYears | null;
  foreignYears: CrsAnswers['foreignYears'];
  offer: typeof OFFERS[number] | null;
  offerNoc: string | null;
  continuous: boolean | null;
  recent: boolean | null;
  tradeYears: boolean | null;
  tradeDocument: boolean | null;
  recommendation: boolean | null;
  related: boolean | null;
  family: number | null;
  authorizedJob: boolean;
  workingPermit: boolean;
  chosen: string | null;
  score: number | null;
  estimate: boolean;
}

const integer = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
const choice = <T>(items: readonly T[], v: unknown) => items.find(item => item === v) ?? null;
const answer = (v: unknown) => typeof v === 'boolean' ? v : null;
const occupation = (v: unknown) => typeof v === 'string' && /^\d[0-5]\d{3}$/.test(v) ? v : null;

export function sanitizeCandidate(raw: unknown): Candidate {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<Candidate>;
  const offer = choice(OFFERS, c.offer);
  return {
    age: integer(c.age, 17, 100), education: choice(EDUCATION.map(e => e.value), c.education), noc: occupation(c.noc),
    english: choice(BENCHMARKS, c.english), french: choice(BENCHMARKS, c.french), partner: answer(c.partner),
    canadianYears: choice([0, 1, 2, 3, 4, 5] as const, c.canadianYears), foreignYears: choice([0, 1, 2, 3] as const, c.foreignYears),
    recommendation: offer === 'rcip' || offer === 'rural-program' ? answer(c.recommendation) : null,
    offer, offerNoc: offer && offer !== 'none' ? occupation(c.offerNoc) : null,
    continuous: answer(c.continuous), recent: answer(c.recent), tradeYears: answer(c.tradeYears),
    tradeDocument: answer(c.tradeDocument), related: answer(c.related), family: integer(c.family, 1, 100),
    authorizedJob: !!offer && offer !== 'none' && c.authorizedJob === true, workingPermit: c.workingPermit === true,
    chosen: typeof c.chosen === 'string' && /^[a-z][a-z0-9-]{0,62}$/.test(c.chosen) ? c.chosen : null,
    score: integer(c.score, 0, CRS_RULES.maximum), estimate: c.estimate === true,
  };
}

const KEY = 'nw:immigration-candidate:v1';
export function readCandidate(): Candidate | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? sanitizeCandidate(saved) : null;
  } catch { return null; }
}

export function writeCandidate(c: Candidate | null) {
  try {
    if (c) window.localStorage.setItem(KEY, JSON.stringify(sanitizeCandidate(c)));
    else window.localStorage.removeItem(KEY);
    return true;
  } catch { return false; }
}

const express = {
  amounts: [15263, 19001, 23360, 28362, 32168, 36280, 40392], additional: 4112,
  edition: '2025-07-07', url: EE + '/documents/proof-funds.html',
};
const community = { amounts: [10507, 13080, 16080, 19524, 22143, 24975, 27806], additional: 2831, edition: '2025-07-29' };
export const FUNDS = {
  'express-entry-cec': express, 'express-entry-fswp': express, 'express-entry-fstp': express,
  aip: { amounts: [3815, 4750, 5840, 7090, 8042, 9070, 10098], additional: 1028,
    edition: '2025-07-29', url: ATLANTIC + '/proof-funds.html' },
  'rural-program': { ...community, url: RURAL + '/eligibility/proof-funds.html' },
  rcip: { ...community, url: RCIP + '/proof-funds.html' },
  fcip: { ...community, url: FCIP + '/proof-funds.html' },
};

/** The exemption depends on the route. Household size in Budget alone cannot establish family size. */
export function proofOfFunds(id: RouteId, c: Candidate) {
  if (id === 'express-entry-cec' || (id.startsWith('express-entry-') ? c.authorizedJob : c.workingPermit)) return 0;
  const size = integer(c.family, 1, 100);
  if (!size || (size < 2 && c.partner)) return null;
  const table = FUNDS[id];
  return table.amounts[size - 1] ?? table.amounts[6] + (size - 7) * table.additional;
}

interface Criterion {
  rule: string;
  met: boolean | null;
  source: string;
}

export interface Pathway {
  id: RouteId;
  criteria: Criterion[];
  review: string;
  url: string;
}

const criterion = (rule: string, met: boolean | null, source: string): Criterion => ({ rule, met, source });
const min = (level: number | null, required: number) => level === null ? null : level >= required;
const trade = /^(?:72(?!6)|73|82|83|92|93(?!2)|6320|62200)/;
const teer = (code: string | null) => code ? Number(code[1]) : null;
const eeRules = EE + '/who-can-apply.html';
const fswp = EE + '/who-can-apply/federal-skilled-workers.html';
const fstp = EE + '/who-can-apply/federal-skilled-trades.html';
const cec = EE + '/who-can-apply/canadian-experience-class.html';

// Only the listed criteria are compared. "Unknown" stays distinct from a gap or an affirmative answer.
export function pathways(c: Candidate): Pathway[] {
  const primary = teer(c.noc);
  const offered = teer(c.offerNoc);
  const skilled = criterion('Work in TEER 0, 1, 2 or 3', primary === null ? null : primary <= 3, eeRules);
  const secondary = (url: string, higher = false) => criterion(higher ? 'At least a one-year post-secondary credential' :
    'Secondary school or higher', c.education === null ? null : c.education !== 'none' && (!higher || c.education !== 'secondary'), url);
  function language(n: number, source: string, label = 'CLB or NCLC ' + n + ' in each skill') {
    const met = (c.english ?? 0) >= n || (c.french ?? 0) >= n;
    return criterion(label, met || (c.english === null || c.french === null ? null : false), source);
  }
  const offer = (id: RouteId, url: string) => criterion('Valid job offer from a designated employer for this program',
    c.offer === null || c.offer === 'other' ? null : c.offer === id, url);
  const community = (id: 'rural-program' | 'rcip' | 'fcip', base: string): Pathway => ({
    id, url: base + '.html',
    criteria: [
      offer(id, base + '.html'),
      ...(id === 'fcip' ? [] : [criterion(id === 'rcip'
        ? 'Unexpired pilot recommendation dated December 31, 2026 or earlier'
        : 'Valid community recommendation for the permanent program',
        c.offer === id ? c.recommendation : null, id === 'rcip' ? PILOTS + '/rural-immigration.html' : RURAL_EMPLOYERS)]),
      id === 'fcip' ? criterion('French at NCLC 5 in all four skills', min(c.french, 5), base + '/language-test.html')
        : offered === null ? criterion('Language depends on offer TEER. Enter the offer occupation.', null, base + '/language-test.html')
        : language(offered < 2 ? 6 : offered < 4 ? 5 : 4, base + '/language-test.html'),
      secondary(base + '/education-assessment.html'),
      criterion('One related year in the past three or a qualifying local graduate exemption',
        c.offer === id ? c.related : null, base + '/work-experience.html'),
    ],
    review: 'Confirm local occupation priorities, community recommendation, settlement funds and intake.' +
      (id === 'rcip' ? ' Pilot closure on January 1, 2027. Apply before your qualifying pilot recommendation expires.'
        : id === 'rural-program' ? ' IRCC lists January 1, 2027 as the start date. Verify designation under the permanent program.' : ''),
  });
  const results: Pathway[] = [
    { id: 'express-entry-fswp', url: fswp, criteria: [
      skilled, language(7, eeRules), secondary(fswp),
      criterion('One continuous paid year in the primary occupation in the past ten', c.continuous, fswp),
    ], review: 'Check duties, 1,560 hours, settlement funds and the separate minimum of 67 out of 100 selection points.' },
    { id: 'express-entry-cec', url: cec, criteria: [
      skilled, primary === null ? criterion('Language depends on your work TEER. Select an occupation.', null, eeRules)
        : language(primary < 2 ? 7 : 5, eeRules),
      criterion('One year of authorized skilled Canadian work in the past three', c.canadianYears === 0 ? false : c.recent, cec),
    ], review: 'Check work authorization and the exclusions for full-time students and self-employment. No minimum education.' },
    { id: 'express-entry-fstp', url: fstp, criteria: [
      criterion('Occupation in an eligible skilled trade group', c.noc ? trade.test(c.noc) : null, fstp),
      criterion('Two years in that skilled trade in the past five', c.tradeYears, fstp),
      criterion('Valid full-time offer for at least one year or Canadian trade certificate', c.tradeDocument, fstp),
      // A minimum of 4 is inconclusive if the two oral abilities are stronger.
      { ...language(5, eeRules, 'Speaking and listening 5+, reading and writing 4+ in one language'),
        met: language(5, eeRules).met || (language(4, eeRules).met === false ? false : null) },
    ], review: 'Check the four individual language scores, 3,120 hours, certification, funds and where you were qualified to practise.' },
    { id: 'aip', url: ATLANTIC + '/how-to-immigrate/eligibility.html', criteria: [
      offer('aip', ATLANTIC + '/how-to-immigrate/job-offer.html'),
      criterion('Offer in TEER 0 to 4', offered === null ? null : offered < 5, ATLANTIC + '/how-to-immigrate/job-offer.html'),
      offered === null ? criterion('Enter the offer occupation to check language', null, ATLANTIC + '/language-testing.html')
        : language(offered < 4 ? 5 : 4, ATLANTIC + '/language-testing.html'),
      offered === null ? criterion('Enter the offer occupation to check education', null, ATLANTIC + '/education-assessment.html')
        : secondary(ATLANTIC + '/education-assessment.html', offered < 2),
      criterion('One related year in the past five or an Atlantic graduate exemption',
        c.offer === 'aip' ? c.related : null, ATLANTIC + '/how-to-immigrate/work-experience.html'),
    ], review: 'Confirm offer duration, work duties, settlement plan, funds and provincial endorsement.' },
    community('rural-program', RURAL + '/eligibility'), community('rcip', RCIP), community('fcip', FCIP),
  ];
  return results;
}

export function outcome(p: Pathway) {
  return p.criteria.some(r => r.met === false) ? 'gap' : p.criteria.some(r => r.met === null) ? 'unknown' : 'aligned';
}

function uniform(test: 'celpip' | 'tef', level: Benchmark): LanguageAnswer {
  return level ? { test, scores: { listening: level, speaking: level, reading: level, writing: level } } : emptyLanguage('none');
}

/** Explicit, simplified what-if only. The full calculator accepts unequal scores and additional factors. */
export function simplifiedAnswers(c: Candidate): CrsAnswers | null {
  if (!c.estimate || c.english === null || c.french === null || c.partner === null || (!c.english && !c.french)) return null;
  const en = uniform('celpip', c.english);
  const fr = uniform('tef', c.french);
  return {
    ...emptyCrsAnswers(), maritalStatus: c.partner ? 'married' : 'single', spouseCanadian: false, spouseAccompanying: c.partner,
    age: c.age, education: c.education, canadianEducation: 'none', testsRecent: true,
    firstLanguage: c.english >= c.french ? en : fr, secondLanguage: c.english >= c.french ? fr : en,
    canadianYears: c.canadianYears, foreignYears: c.foreignYears, highWageExperience: 'none',
    tradeCertificate: false, jobOffer: 'none', nomination: false, sibling: false,
    spouseEducation: 'none', spouseCanadianYears: 0, spouseLanguage: emptyLanguage('none'),
  };
}

export function simulate(c: Candidate) {
  const answers = simplifiedAnswers(c);
  const result = answers && assessCrs(answers);
  return result?.status === 'complete' ? result.score.total : null;
}

/** Recalculate the entire score so language and experience interactions and caps are respected. */
export function whatIf(answers: CrsAnswers) {
  const base = assessCrs(answers);
  if (base.status !== 'complete') return [];
  const rows: { label: string; score: number; change: number }[] = [];
  function tryChange(label: string, patch: Partial<CrsAnswers>) {
    const result = assessCrs({ ...answers, ...patch });
    if (result.status === 'complete' && base.status === 'complete') {
      rows.push({ label, score: result.score.total, change: result.score.total - base.score.total });
    }
  }
  const language = { ...answers.firstLanguage, scores: { ...answers.firstLanguage.scores } };
  if (ABILITIES.some(skill => language.scores[skill] !== 10)) {
    for (const skill of ABILITIES) {
      const level = language.scores[skill]!;
      language.scores[skill] = BENCHMARKS[BENCHMARKS.indexOf(level) + 1] ?? 10;
    }
    tryChange('First language · next band in each skill, up to 10', { firstLanguage: language });
  }
  const next = EDUCATION[EDUCATION.findIndex(e => e.value === answers.education) + 1];
  if (next) tryChange(next.label, { education: next.value });
  if (answers.canadianYears! < 5) tryChange('One more year of skilled Canadian work', {
    canadianYears: (answers.canadianYears! + 1) as WorkYears, highWageExperience: answers.highWageExperience ?? 'none',
  });
  if (answers.foreignYears! < 3) tryChange('One more year of skilled foreign work', {
    foreignYears: (answers.foreignYears! + 1) as CrsAnswers['foreignYears'],
  });
  return rows;
}

export function candidateSummary(c: Candidate) {
  const crs = c.score ?? simulate(c);
  const profile = [
    c.noc && 'NOC ' + c.noc, c.english && 'CLB ' + c.english, c.french && 'NCLC ' + c.french,
    EDUCATION.find(item => item.value === c.education)?.label, c.score === null && crs !== null && 'Simplified CRS estimate',
  ].filter(Boolean).join(' · ');
  return {
    profile, crs, chosen: c.chosen,
    programs: pathways(c).filter(p => outcome(p) === 'aligned').map(p => p.id),
    funds: isRoute(c.chosen) ? proofOfFunds(c.chosen, c) : null,
  };
}
