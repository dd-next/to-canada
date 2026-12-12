import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChartRenderer } from '../charts/ChartRenderer';
import { Combobox } from '../components/ui/Combobox';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { SourceNote } from '../components/ui/SourceNote';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { formatCAD, formatDate, formatNumber, missingReason, qualityNotes } from '../lib/format';
import { normalize, PROVINCE_ORDER, provinceName } from '../lib/places';
import { useUrlState } from '../lib/state';
import type { ChartSpec, Flag } from '../types/contract';
import type { FieldDirectory } from '../types/study';
import type { GraduateTable, PublishedField, TuitionSeries, TuitionTable } from '../types/study-costs';
import '../styles/study.css';

const overall = 'all';
const choose = { value: '', label: 'Choose a published group' };
const geoOptions = [{ value: 'CA', label: 'Canada' }, ...PROVINCE_ORDER.map(p => ({ value: p, label: provinceName(p) }))];
// Preserve published qualification selections while the independent graduate detail is loading or unavailable.
const fallbackQualifications = [
  { id: '1', label: 'Total, educational qualification' },
  { id: '2', label: 'Career, technical or professional training short credential' },
  { id: '3', label: 'Career, technical or professional training certificate' },
  { id: '4', label: 'Career, technical or professional training diploma' },
  { id: '5', label: 'Post career, technical or professional training program certificate' },
  { id: '6', label: 'Undergraduate certificate' },
  { id: '7', label: 'Undergraduate degree' }, { id: '8', label: 'Post-baccalaureate non-graduate diploma' },
  { id: '9', label: 'Professional degree' }, { id: '10', label: "Master's diploma" },
  { id: '11', label: "Master's degree" }, { id: '12', label: 'Doctoral degree' },
  { id: '13', label: 'Other educational qualifications' },
];
const money = (value: number | null | undefined, flags?: Flag[]) => value == null ? missingReason(flags) : formatCAD(value);

function groupLabel(field: PublishedField, fields: PublishedField[]) {
  const parent = fields.find(f => f.id === field.parentId);
  const label = field.label + (field.classificationCode ? ' [' + field.classificationCode + ']' : '');
  return parent && parent.parentId ? `${label} — ${parent.label}` : label;
}

function selectedGroup(requested: string | null, fields: PublishedField[], fallback: string) {
  if (requested && fields.some(f => f.id === requested)) return requested;
  if (fallback) return fallback;
  const mostSpecific = fields.filter(f => !fields.some(other => other.parentId === f.id));
  return mostSpecific.length === 1 ? mostSpecific[0].id : '';
}

function TuitionResult({ data, geo, level, group, groupName, period, setPeriod }: {
  data: TuitionTable; geo: string; level?: TuitionSeries['level']; group: string; groupName: string;
  period: string; setPeriod: (value: string) => void;
}) {
  const index = data.periods.indexOf(period);
  const series = data.series.find(s => s.geo === geo && s.level === level && s.studentStatus === 'international' && s.fieldId === (group === overall ? null : group));
  const canadian = data.series.find(s => s.geo === geo && s.level === level && s.studentStatus === 'canadian' && s.fieldId === null);
  const point = series?.points[index];
  const name = geoOptions.find(o => o.value === geo)?.label ?? geo;
  const history: ChartSpec | null = series && series.points.some(p => p.value !== null) ? {
    id: 'study-tuition-trend', type: 'line', unit: 'CAD', title: 'International tuition by academic year',
    subtitle: [name, level, groupName, 'current CAD'].join(' · '), sourceIds: [series.sourceId],
    series: [{ id: 'tuition', label: 'International tuition', points: data.periods.map((x, i) => ({ x, y: series.points[i].value, f: series.points[i].flags })) }],
    dataNote: 'Weighted mean tuition for full-time degree students. Each point uses dollars of that academic year.',
  } : null;
  return <section className="study-cost-result" aria-labelledby="tuition-result">
    <h2 id="tuition-result" className="h2">Average international tuition</h2>
    <p className="study-note">{name} · {level ? level + ' degree programs' : 'credential outside a single tuition level'} · {groupName || 'No matching field'}</p>
    <Select label="Academic year" value={period} onChange={setPeriod} options={[...data.periods].reverse().map(v => ({ value: v, label: v }))} />
    {!level ? <p>These fee tables cover full-time undergraduate and graduate degree programs. Ask the school for this program’s fee.</p>
      : !group ? <p>The published groups do not identify a single tuition amount for this selection.</p>
      : <><p className="study-price" data-testid="international-tuition">{point?.value == null ? 'Unavailable' : formatCAD(point.value)}</p>
        <p>{point?.value == null ? (series ? missingReason(point?.flags) : 'No value published for this geography and field.') : 'per academic year, current CAD'}
          {point?.value != null && qualityNotes(point.flags).length > 0 && <> · {qualityNotes(point.flags).join(' · ')}</>}</p></>}
    {group === overall && canadian?.points[index]?.value != null && <p>Canadian students at the same level averaged {formatCAD(canadian.points[index].value)}.</p>}
    <p className="study-note">Statistics Canada weights fees at publicly funded degree-granting institutions by enrolment. Each school sets its actual program fees.</p>
    {level === 'graduate' && <p className="study-note">Graduate fees cover eight- or twelve-month programs. The overall mean excludes executive and regular MBAs. Medical, dental and veterinary hospital residencies are excluded.</p>}
    <SourceNote sourceId={series?.sourceId ?? (group !== overall && level ? data.fieldSourceIds[level] : data.sourceId)} period={period} />
    {history && <ChartRenderer spec={history} />}
  </section>;
}

function GraduateResult({ data, geo, qualification, field }: { data: GraduateTable; geo: string; qualification: string; field: string }) {
  const measuredGeo = ['YT', 'NT', 'NU'].includes(geo) ? 'TE' : geo;
  const name = data.geographies[measuredGeo]?.label;
  const nameOfField = data.fields.find(f => f.id === field);
  return <section className="study-cost-result" aria-labelledby="graduate-result">
    <h2 className="h2" id="graduate-result">Median employment income</h2>
    <p className="study-note">{name ?? 'Unavailable geography'} · location of the public institution of graduation. Graduates may earn income elsewhere.</p>
    <p>{data.qualifications.find(q => q.id === qualification)?.label} · {nameOfField ? groupLabel(nameOfField, data.fields) : 'No matching field'}</p>
    {(['2', '5'] as const).map(years => {
      const horizon = data.horizons[years];
      return <div key={years} className="study-horizon"><h3 className="h3">{years === '2' ? 'Two' : 'Five'} years after graduation</h3>
        <p>Class of {horizon.cohort} · {horizon.earningsYear} income · {horizon.priceBasis}</p>
        <table className="data-table study-earnings-table"><caption className="sr-only">{years}-year graduate employment income and group size</caption>
          <thead><tr><th scope="col">Student status in Canada</th><th scope="col">Median</th><th scope="col">Graduates</th></tr></thead>
          <tbody>{(['international', 'all'] as const).map(status => {
            const cell = horizon.cells[[measuredGeo, qualification, field, status].join('.')];
            return <tr key={status}><th scope="row">{status === 'international' ? 'International students' : 'Canadian and international students'}</th>
              <td>{money(cell?.median, cell?.medianFlags)}{cell?.median != null && <small>{qualityNotes(cell.medianFlags).join(' · ')}</small>}</td>
              <td>{cell?.count == null ? missingReason(cell?.countFlags) : formatNumber(cell.count)}{cell?.count != null && <small>{qualityNotes(cell.countFlags).join(' · ')}</small>}</td>
            </tr>;
          })}</tbody></table>
        <p className="study-version">Released {formatDate(horizon.sourceUpdated)}</p><SourceNote sourceId={horizon.sourceId} period={horizon.cohort} />
      </div>;
    })}
    <p className="study-note">Each horizon uses a different graduating class. Both include ages 15–64 at graduation, all genders, with linked Canadian tax data and reported employment income. Counts include zero earnings and are randomly rounded. Medians exclude zero earnings and are rounded to the nearest $100. Full-time students in the earnings year are excluded. Many graduates who leave Canada fall outside this measure.</p>
  </section>;
}

export default function StudyCostsPage() {
  const title = 'Tuition and graduate earnings';
  usePageTitle(title);
  const fees = useJSON<TuitionTable>('study/tuition.json');
  const incomes = useJSON<GraduateTable>('study/outcomes.json');
  const directory = useJSON<FieldDirectory>('study/pgwp-fields.json');
  const [params, update] = useUrlState();
  const geo = params.get('province') ?? 'CA';
  const place = params.get('place');
  const noc = params.get('noc');
  const context = new URLSearchParams();
  if (noc) context.set('noc', noc);
  if (place) context.set('place', place);
  const qualification = params.get('qualification') ?? '7';
  const selection = params.get('field') ?? overall;
  const feesData = fees.data;
  const incomeData = incomes.data;
  const fieldOptions = useMemo(() => {
    const codes = new Map(directory.data?.rows.map(r => [r.cip, r.title]));
    return [
      { key: overall, label: 'All fields of study' },
      { key: 'groups', label: 'Browse published field groups' },
      ...[...codes].sort(([a], [b]) => a.localeCompare(b)).map(([key, title]) => ({ key, label: key + ' · ' + title })),
    ].map(option => ({ ...option, item: normalize(option.label) }));
  }, [directory.data]);
  const program = qualification === '9' ? params.get('tuitionLevel') : null;
  const level = qualification === '7' || program === 'undergraduate' ? 'undergraduate'
    : ['11', '12'].includes(qualification) || program === 'graduate' ? 'graduate' : undefined;
  const qualifications = incomeData?.qualifications ?? fallbackQualifications;
  const qa = qualifications.find(q => q.id === qualification);
  const tuitionGroups = level ? feesData?.fields[level] ?? [] : [];
  const graduateGroups = incomeData?.fields ?? [];
  const custom = selection === 'groups';
  const keyed = selection !== overall && !custom;
  const mapping = feesData?.byCip[selection];
  const outcomeMap = incomeData?.byCip[selection];
  const incomeQualification = outcomeMap?.professionalQualificationId && qualification === '7'
    ? outcomeMap.professionalQualificationId : qualification;
  const feeChoices = custom ? tuitionGroups : tuitionGroups.filter(f => level && mapping?.[level]?.includes(f.id));
  const outChoices = custom ? graduateGroups : graduateGroups.filter(f => outcomeMap?.fieldIds.includes(f.id));
  const tGroup = selection === overall ? overall : selectedGroup(params.get('tuitionField'), feeChoices, custom ? overall : '');
  const oGroup = selection === overall ? '1' : selectedGroup(params.get('outcomeField'), outChoices, custom ? '1' : '');
  const feeName = tGroup === overall ? 'All fields' : tuitionGroups.find(f => f.id === tGroup)?.label ?? '';
  const latest = feesData?.periods.at(-1) ?? '';
  const selectedYear = params.get('year') ?? latest;
  const selectedField = fieldOptions.find(o => o.key === selection);
  const fallbackField = !directory.data && /^\d{2}\.\d{4}$/.test(selection)
    ? { key: selection, label: 'CIP ' + selection, item: selection } : null;
  return <div className="page study">
    <SectionHeader level={1} title={title} dek="Compare university tuition with employment income reported by graduates of Canadian public institutions. Choose a geography, credential and field to see which figures the two surveys publish." />
    {(fees.loading || incomes.loading || directory.loading) && <p role="status">Loading education tables…</p>}
    {fees.error && <EmptyState title="Tuition table could not be loaded">Reload to try again.</EmptyState>}
    {incomes.error && <EmptyState title="Graduate earnings table could not be loaded">Reload to try again.</EmptyState>}
    {directory.error && <p role="status">The IRCC code directory could not be loaded. You can still browse the published field groups.</p>}
    {(feesData || incomeData) && <>
      <div className="study-cost-filters">
        <Select label="Province or territory" value={geo} options={geoOptions} onChange={province => update({ province, place: null })} />
        <Select label="Graduate qualification" value={qualification} options={qualifications.map(q => ({ value: q.id, label: q.label }))}
          onChange={v => update({ qualification: v, tuitionLevel: null, tuitionField: null })} />
        <Combobox label="Field of study" aria-label="Field of study" openOnFocus selectOnFocus
          placeholder="Search by field or CIP code" selected={selectedField ?? fallbackField}
          search={query => {
            const term = normalize(query);
            return fieldOptions.filter(o => o.item.includes(term));
          }}
          onSelect={option => update({ field: option?.key ?? null, tuitionField: null, outcomeField: null })} />
        {qualification === '9' && <Select label="Tuition level reported by your school" value={program ?? ''} onChange={v => update({ tuitionLevel: v, tuitionField: null })}
          options={[{ value: '', label: 'Choose the school’s reporting level' }, { value: 'undergraduate', label: 'Undergraduate' }, { value: 'graduate', label: 'Graduate' }]} />}
        {custom && <p className="study-note">These sources use different groupings. Choose each published group, or select a six-digit program code above to see the official correspondence.</p>}
        {feesData && (custom || feeChoices.length > 1) && level && <Select label="Published tuition field" value={tGroup} onChange={v => update({ tuitionField: v })}
          options={[custom ? { value: overall, label: 'All fields' } : choose, ...feeChoices.map(f => ({ value: f.id, label: f.label }))]} />}
        {incomeData && (custom || outChoices.length > 1) && <Select label="Published graduate field" value={oGroup} onChange={v => update({ outcomeField: v })}
          options={[choose, ...outChoices.map(f => ({ value: f.id, label: groupLabel(f, graduateGroups) }))]} />}
      </div>
      {keyed && <p className="study-note">CIP {selection}. Figures describe the published groups that contain this code. {mapping?.reason} {outcomeMap?.reason !== mapping?.reason && outcomeMap?.reason} {outcomeMap?.qualificationNote}{' '}
        <Link to={'/study/fields?' + context + '&q=' + encodeURIComponent(selection) + '#fields-table'}>See this code in the IRCC field list</Link>.{' '}
        <Link to={'/study/schools?' + context + '&field=' + encodeURIComponent(selection) + (geo === 'CA' ? '' : '&province=' + geo)}>Browse schools by location</Link>.</p>}
      {mapping?.credentialEvidence && feesData && <p className="study-note">Credential evidence for the {feesData.classificationPeriod} tuition guide
        {' '}(updated {formatDate(feesData.classificationUpdated)}). {mapping.credentialEvidence.map(e =>
          e.sourceId === 'statcan-tlac-guide' ? 'TLAC Appendix A · ' + e.text : 'CIP Canada 2021 · ' + e.prefix + ' ' + e.text).join(' · ')}</p>}
      {keyed && <SourceNote sourceId={['statcan-tlac-guide', 'statcan-cip-2021', 'statcan-cip-2021-alternative']} />}
      {!geoOptions.some(g => g.value === geo) || !qa || (keyed && !mapping && !outcomeMap && !selectedField)
        ? <EmptyState title="Selection unavailable">Choose a published geography, qualification and field.</EmptyState>
        : <div className="study-cost-pair">
          {feesData && <TuitionResult data={feesData} geo={geo} level={level} group={tGroup} groupName={feeName}
            period={feesData.periods.includes(selectedYear) ? selectedYear : latest} setPeriod={year => update({ year })} />}
          {incomeData && <GraduateResult data={incomeData} geo={geo} qualification={incomeQualification} field={oGroup} />}
        </div>}
    </>}
  </div>;
}
