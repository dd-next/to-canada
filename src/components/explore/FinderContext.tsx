import { Link } from 'react-router-dom';
import type { Place } from '../../types/contract';
import type { RegulationTable } from '../../types/regulation';
import type { evidence } from '../../model/shortlist';
import { occupationProfilePath } from '../../lib/occupationLinks';
import { STATUS_LABEL, requirementLabel } from '../../lib/regulation';
import { geoQualifier } from '../../lib/format';

type Props = {
  place: Place;
  area: ReturnType<typeof evidence>;
  noc: string | null;
  regulation?: RegulationTable;
};

export function FinderContext({ place, area, noc, regulation }: Props) {
  const { care, safety, school } = area;
  const rules = regulation?.records.filter(r => r.noc === noc && r.jurisdiction === place.province) ?? [];
  return (
    <div className="finder-context">
      {care?.provider != null && <p><b>{care.provider}%</b> with a primary care provider · {care.name} health region · {care.period}
        {care.caution && <span className="finder-warn"> · Use with caution</span>}</p>}
      {safety && <p>Crime Severity Index · {safety.area} <b>{safety.overall}</b> · Canada {safety.canada} · {safety.year}</p>}
      {school && <p><Link className="link" to={'/study/schools?pgwp=1&place=' + place.id}>{school.value} {school.value === 1 ? 'school' : 'schools'} with a PGWP listing</Link> · {geoQualifier(school) ?? place.statLabel} · {school.period}</p>}
      {noc && <p><Link className="link" to={occupationProfilePath(noc, place.id) + '#licensing'}>Licensing in {place.province}</Link>
        {rules.length ? rules.map(r => {
          const group = regulation?.occupations.find(o => o.groupId === r.groupId);
          return <span key={r.groupId}> · {group?.group ?? 'NOC ' + noc} · {requirementLabel(regulation!, r) ?? STATUS_LABEL[r.status]}</span>;
        }) : ' · Check requirements with the regulator'}</p>}
    </div>
  );
}
