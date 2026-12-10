import { OUTLOOK_COLORS, OUTLOOK_LABELS } from '../../lib/outlook';

export interface OutlookScaleProps {
  /** Index of the rating to mark (0 = very limited), or null for none. */
  rating: number | null;
  /** Text under the marker, e.g. the place name. */
  markLabel?: string;
  /** Count per rating step, to print under each step (all-places strip). */
  counts?: number[];
}

/** The five ESDC rating steps, worst to best. The marked step is outlined and named in text, never colour alone. */
export function OutlookScale({ rating, markLabel, counts }: OutlookScaleProps) {
  const summary = counts
    ? `Places at each step: ${OUTLOOK_LABELS.map((l, i) => `${l} ${counts[i]}`).join(', ')}.`
    : rating === null
      ? ''
      : `${OUTLOOK_LABELS[rating]}, step ${rating + 1} of ${OUTLOOK_LABELS.length}.`;
  return (
    <div className="oscale" role="img" aria-label={`Employment outlook scale, ${OUTLOOK_LABELS[0].toLowerCase()} to ${OUTLOOK_LABELS[OUTLOOK_LABELS.length - 1].toLowerCase()}. ${summary}`.trim()}>
      <ol className="oscale__steps" aria-hidden="true">
        {OUTLOOK_LABELS.map((label, i) => (
          <li key={label} className={['oscale__step', rating === i && 'is-on'].filter(Boolean).join(' ')}>
            <span className="oscale__swatch" style={{ background: OUTLOOK_COLORS[i] }} />
            <span className="oscale__label">{label}</span>
            {counts && <span className="oscale__count num">{counts[i]}</span>}
            {rating === i && markLabel && <span className="oscale__mark">▲ {markLabel}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
