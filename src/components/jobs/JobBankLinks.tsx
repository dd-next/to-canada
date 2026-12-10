import type { Occupation, Place } from '../../types/contract';
import { jobSearchLinks, type JobSearchConfig } from '../../adapters/jobs';
import { formatDate } from '../../lib/format';
import { Icon } from '../ui/Icon';

export interface JobBankLinksProps {
  config: JobSearchConfig | undefined;
  place?: Place | null;
  occupation?: Pick<Occupation, 'title'> | null;
  noc?: string | null;
}

/**
 * Verified Job Bank search links for an occupation and place (from the job-board adapters).
 * Template labels carry the same placeholders as the URLs ({query}, {city}, {noc}); links only, no postings are fetched.
 */
export function JobBankLinks({ config, place, occupation, noc }: JobBankLinksProps) {
  const links = jobSearchLinks({ noc: noc ?? undefined, occupationTitle: occupation?.title, place: place ?? undefined }, config);
  const city = (place && config?.placeLocations?.[place.id]?.label?.replace(/\s*\([A-Z]{2}\)$/, '')) ?? place?.name ?? 'your city';
  const fillLabel = (t: string) =>
    t
      .replace(/\{query\}/g, occupation?.title ?? 'your occupation')
      .replace(/\{city\}/g, city)
      .replace(/\{noc\}/g, noc ?? 'NOC')
      .replace(/\{province\}/g, place?.province ?? '');
  return (
    <ul className="pjobs">
      {links.map((l) => (
        <li key={l.url}>
          <a href={l.url} target="_blank" rel="noreferrer noopener" className="pjobs__link">
            <span className="pjobs__label">{fillLabel(l.label)}</span>
            <Icon name="external" size={16} />
          </a>
          <p className="pjobs__desc">{l.description}</p>
          {l.verifiedAt && <p className="pjobs__meta mono">Link pattern checked {formatDate(l.verifiedAt)}</p>}
        </li>
      ))}
    </ul>
  );
}
