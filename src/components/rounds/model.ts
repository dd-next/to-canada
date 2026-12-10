import type { IRCCUpdate } from '../../types/updates';

export type RoundEntry = IRCCUpdate & { draw: NonNullable<IRCCUpdate['draw']> };

const roundNumbers = new Intl.Collator('en-CA', { numeric: true });

export function getRounds(entries: IRCCUpdate[]): RoundEntry[] {
  return entries
    .filter((entry): entry is RoundEntry => entry.type === 'express_entry' && !!entry.draw)
    .sort((a, b) => b.draw.date.localeCompare(a.draw.date) || roundNumbers.compare(b.draw.round, a.draw.round));
}

export function filterRounds(rounds: RoundEntry[], category: string, year: string): RoundEntry[] {
  return rounds.filter(({ draw }) =>
    (!category || draw.category === category) && (!year || draw.date.slice(0, 4) === year));
}
