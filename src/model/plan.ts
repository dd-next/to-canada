import { sanitizeScenario, type Scenario, type ScenarioModel } from '../components/budget/scenario';
import { cleanPicks, type PlanPick } from '../components/plan/picks';
import { sanitizeCandidate, type Candidate } from './immigrationExplorer';
import { normalizeServiceText } from '../components/services/filter';
import { provinceName } from '../lib/places';
import type { Place } from '../types/contract';
import type { ServiceEntry } from '../types/services';

export const PLAN_KEY = 'nw:plans:v1';
export const phases = ['Before you move', 'First 7 days', 'First 30 days', 'First 90 days'];
export interface Task {
  id: string;
  label: string;
  phase: number;
}
export interface Checklist {
  done: string[];
  deadlines: Record<string, string>;
  custom: Task[];
}
export interface Draft extends Checklist {
  name: string;
  arrival: string;
  active: string | null;
}
export interface SavedPlan extends Checklist {
  id: string;
  name: string;
  arrival: string;
  savedAt: string;
  sourceDate: string;
  scenario: Scenario;
  picks: PlanPick[];
  candidate: Candidate | null;
  totals: Totals;
}
export interface PlanBook { saved: SavedPlan[]; draft: Draft }

export function blankDraft(): Draft {
  return { name: '', arrival: '', active: null, done: [], deadlines: {}, custom: [] };
}

// Calendar days, independent of local time zone and daylight saving transitions.
export function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value);
}

export function deadline(arrival: string, days: number): string {
  if (!validDay(arrival)) return '';
  const shifted = new Date(Date.parse(arrival) + days * 86400000).toISOString().slice(0, 10);
  return validDay(shifted) ? shifted : '';
}

export function tasksFor(s: Scenario, candidate: Candidate | null, draft: Draft) {
  const tasks: (Task & { days: number })[] = [];
  const add = (id: string, label: string, days: number) =>
    tasks.push({ id, label, days, phase: days < 0 ? 0 : days <= 7 ? 1 : days <= 30 ? 2 : 3 });
  add('route', 'Check your immigration route and required documents', -120);
  if (candidate) {
    add('language', 'Review language test results and expiry dates', -100);
    add('funds', 'Confirm proof of funds and collect bank letters if required', -30);
  }
  if (s.noc || s.secondNoc) add('licence', 'Check professional licensing and credential recognition', -90);
  if (s.student) add('study', 'Verify admission, tuition and study permit requirements', -90);
  if (s.childCount || s.user.childcare || s.user.children) {
    add('care', 'Ask about child care waitlists and school enrolment', -75);
    add('family', 'Confirm child care arrangements and family benefit rules', 20);
  }
  add('expenses', 'Check first-year expenses and cash reserves', -45);
  add(s.buying ? 'buy' : 'rent', s.buying ? 'Confirm closing costs and temporary accommodation' : 'Verify the lease, deposit rules and temporary housing', -21);
  add('cover', 'Check health coverage start dates and arrange interim insurance', -14);
  add('travel', 'Confirm travel, accommodation and essential documents', -7);
  add('health', 'Apply for provincial health coverage if eligible', 2);
  add('sin', 'Check your Social Insurance Number requirements', 3);
  add('bank', 'Arrange banking, phone service and local transport', 7);
  add('work', s.student ? 'Confirm registration and conditions for working while studying' : 'Review local job leads and employment documents', 14);
  add('bills', 'Compare your first month of spending with your budget', 30);
  add('tax', 'Organize tax records and verify benefit applications', 60);
  add('savings', 'Review savings, income and your next housing decision', 90);
  const personal = draft.custom.map(task => ({ ...task, days: [-1, 7, 30, 90][task.phase] }));
  return [...tasks, ...personal].map(t => ({
    ...t, due: draft.deadlines[t.id] ?? deadline(draft.arrival, t.days), complete: draft.done.includes(t.id),
  })).sort((a, b) => a.phase - b.phase || a.due.localeCompare(b.due));
}

export function summarize(model: ScenarioModel) {
  const { result, year } = model;
  return {
    income: model.inputs.takeHomeMonthly,
    spending: result.missingRequiredRecurring.length ? null : result.monthlySpending,
    balance: result.monthlyBalance,
    upfront: result.oneTimeTotal,
    needed: year?.requiredSavings ?? null,
    lowest: year?.lowestSavings ?? null,
    third: year?.months[2].savings ?? null,
    sixth: year?.months[5].savings ?? null,
    final: year?.finalSavings ?? null,
  };
}
export type Totals = ReturnType<typeof summarize>;

const idOk = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]{1,80}$/.test(id);
const text = (s: unknown, len: number) => typeof s === 'string' ? s.slice(0, len) : '';
const number = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? n : null;
function readDraft(raw: Partial<Draft>): Draft {
  const deadlines = Object.fromEntries(Object.entries(raw.deadlines ?? {}).filter(([id, day]) => idOk(id) && validDay(day)));
  const custom = new Map<string, Task>();
  if (Array.isArray(raw.custom)) for (const task of raw.custom) {
    if (!idOk(task?.id) || !task.id.startsWith('custom-') || !Number.isInteger(task.phase) || !phases[task.phase]) continue;
    const label = text(task.label, 140).trim();
    if (label) custom.set(task.id, { id: task.id, label, phase: task.phase });
  }
  return {
    active: idOk(raw.active) ? raw.active : null, name: text(raw.name, 80), arrival: validDay(raw.arrival) ? raw.arrival : '',
    done: Array.isArray(raw.done) ? Array.from(new Set(raw.done.filter(idOk))) : [], deadlines, custom: [...custom.values()],
  };
}

export function readBook(raw: unknown): PlanBook {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<PlanBook>;
  const saved = new Map<string, SavedPlan>();
  if (Array.isArray(input.saved)) for (const item of input.saved) {
    if (!idOk(item?.id) || !text(item.name, 80).trim()) continue;
    const scenario = sanitizeScenario(item.scenario);
    if (!scenario.placeId) continue;
    const candidate = item.candidate;
    const { name, arrival, done, deadlines, custom } = readDraft(item);
    const t = item.totals;
    saved.set(item.id, {
      id: item.id, name, arrival, done, deadlines, custom, scenario, picks: cleanPicks(item.picks),
      candidate: candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? sanitizeCandidate(candidate) : null,
      savedAt: text(item.savedAt, 32), sourceDate: text(item.sourceDate, 32),
      totals: {
        income: number(t?.income), spending: number(t?.spending), balance: number(t?.balance), upfront: number(t?.upfront),
        needed: number(t?.needed), lowest: number(t?.lowest), third: number(t?.third), sixth: number(t?.sixth), final: number(t?.final),
      },
    });
  }
  const draft = readDraft(input.draft ?? {});
  if (draft.active && !saved.has(draft.active)) draft.active = null;
  return { saved: [...saved.values()], draft };
}

export function asDraft(plan: SavedPlan): Draft {
  const { id, name, arrival, done, deadlines, custom } = plan;
  return { active: id, name, arrival, done, deadlines, custom };
}

export function removePlan(book: PlanBook, id: string): PlanBook {
  return {
    saved: book.saved.filter(p => p.id !== id),
    draft: book.draft.active === id ? blankDraft() : book.draft,
  };
}

export function savePlan(book: PlanBook, plan: SavedPlan): PlanBook {
  return { saved: [plan, ...book.saved.filter(p => p.id !== plan.id)], draft: asDraft(plan) };
}

/** Suggest distinct categories with an exact city or jurisdiction match.
 * Regional and agency names alone cannot establish municipal coverage. */
export function localServices(entries: ServiceEntry[], place: Place, scenario: Scenario) {
  const city = normalizeServiceText(place.name);
  const province = normalizeServiceText(provinceName(place.province));
  const priorities = [
    ...(scenario.childCount || scenario.user.childcare ? ['school-board', 'education'] : []),
    ...(scenario.student ? ['education'] : []),
    'health', 'housing', 'transit', 'immigration', 'employment', 'benefits', 'utilities', 'safety',
  ];
  const ranked = entries.flatMap(entry => {
    if (entry.state !== 'current' || !priorities.includes(entry.category)) return [];
    const area = normalizeServiceText(entry.jurisdiction);
    const local = entry.coverage.kind === 'municipal' && city === area;
    const regional = entry.coverage.kind === 'provincial_territorial' && (province === area || (place.province === 'PE' && area === 'pei'));
    if (!local && !regional) return [];
    const studentAid = /student (aid|assistance)/i.test(entry.name);
    if (!scenario.student && studentAid) return [];
    const practical = studentAid || /find (a|your) school|school directory|child ?care|health card|health link|health insurance|8-?1-?1|tenan|trip planner|service advisories|job bank/i.test(entry.name);
    return [{ entry, score: (local ? 0 : 5) + priorities.indexOf(entry.category) - (practical ? 6 : 0) }];
  }).sort((a, b) => a.score - b.score || a.entry.name.localeCompare(b.entry.name, 'en'));
  const chosen = new Map<string, ServiceEntry>();
  for (const { entry } of ranked) if (!chosen.has(entry.category)) chosen.set(entry.category, entry);
  return [...chosen.values()].slice(0, 5);
}
