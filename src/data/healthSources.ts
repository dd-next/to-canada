import type { SourceRecord } from '../types/contract';
import { checked } from './regional-health.json';

const cihi = 'https://www.cihi.ca/en/';
const statcan = 'https://www150.statcan.gc.ca/';
const fixed = 'Fixed edition. The importer checks structure and coverage before replacing the snapshot. New editions require review.';
const record = (id: string, title: string, tableId: string, url: string, referencePeriod: string,
  releaseDate: string, method: string, limit: string): SourceRecord => ({
    id, title, tableId, url, referencePeriod, retrievedAt: checked,
    // Indicator workbooks specify creation days. Their landing pages publish only a month.
    ...(/^cihi-\d+$/.test(id) ? { attribution: 'Workbook created ' + releaseDate + '. Published in ' + releaseDate.slice(0, 7) + '.' } : { releaseDate }),
    publisher: url.startsWith(cihi) ? 'Canadian Institute for Health Information (CIHI)' : 'Statistics Canada',
    licence: url.startsWith(cihi) ? 'CIHI terms of use' : id === 'statcan-odhf' ? 'Open Government Licence – Canada' : 'Statistics Canada Open Licence',
    transformations: [method], notes: [limit, fixed + ' Last successful check ' + checked + '.'],
});

export const healthSources: SourceRecord[] = [
  record('cihi-880', 'Canadians With a Primary Health Care Provider', '880',
    cihi + 'indicators/canadians-with-a-primary-health-care-provider', '2025', '2026-10-06',
    'CCHS adults 18+ by health region. Retain the weighted percentage and confidence interval. Only a single verified survey region qualifies.',
    'This definition excludes private-pay models and stand-alone locums. It includes nurse practitioners and teams.'),
  record('cihi-888', 'Canadians With Same Day or Next Day Access to a Health Provider', '888',
    cihi + 'indicators/canadians-with-same-day-or-next-day-access-to-a-health-provider', '2025', '2026-10-06',
    'CCHS weighted percentages by health region among adults who consulted a provider when sick or concerned in the past year.',
    'Excludes private-pay models. Survey intervals reflect sampling uncertainty.'),
  record('cihi-family-supply', 'Supply, Distribution and Migration of Physicians in Canada', 'Tables C and 3.0',
    cihi + 'physicians', '2025', '2026-10-29',
    'Family medicine physicians per 100,000 residents by health region, rounded to one decimal. Territories use the jurisdiction table.',
    'Scott’s Medical Database, CIHI, raw data provided by OMP (© 2026 Canadian Medical Directory). Ontario delayed. Territorial supply excludes visiting physicians.'),
  record('cihi-811', 'Emergency Department Wait Time for Physician Initial Assessment', '811',
    cihi + 'indicators/emergency-department-wait-time-for-physician-initial-assessment', '2025/2026', '2026-09-21',
    'Fiscal year 90th percentile in hours for reporting emergency departments by health region. Separate hospital networks are excluded.',
    'Partial coverage is flagged. Historical waits cannot predict the wait at a specific hospital.'),
  record('statcan-hr2025', 'Health Regions and Census Geography', '82-402-X2026001',
    statcan + 'n1/pub/82-402-x/2026001/corr-eng.htm', 'September 2025', '2026-04-30',
    'Join 2021 Census dissemination blocks by CSD. Use Ontario planning regions and separate BC delivery areas for physician supply.',
    'Only one unambiguous region qualifies. A municipality crossing boundaries has no regional estimate.'),
  record('statcan-hr2024', 'Health Regions and Census Geography, Alberta zones', '82-402-X2025001',
    statcan + 'n1/pub/82-402-x/2025001/corr-eng.htm', 'September 2024', '2025-03-27',
    'Use the 2024 Alberta zone file for the five zones in CIHI’s survey.',
    'These areas differ from the corridors used for supply and emergency wait times.'),
  record('statcan-odhf', 'Open Database of Healthcare Facilities', 'ODHF v1.1',
    'https://www.statcan.gc.ca/en/lode/databases/odhf', 'November 2019 to June 2020', '2020-08-07',
    'Count hospital records with an explicit matching census subdivision identifier and province. Omit records without an identifier.',
    'Historical inventory only. Some sites provide specialized care. Multiple records can belong to one organization and the inventory may be incomplete.'),
  record('statcan-13-10-0805-01', 'Health characteristics by metropolitan area and population centre', '13-10-0805-01',
    statcan + 't1/tbl1/en/tv.action?pid=1310080501', '2021–2022', '2025-08-06',
    'CCHS regular provider, both sexes, age 12+. Match historical CMA and provincial part identifiers. Territorial values use 2022 interviews only.',
    'Archived estimates. The source specifies 2011 metropolitan boundaries. Survey collection methods and response rates changed between years.'),
  record('statcan-13-10-0484-01', 'Access to a regular family physician', '13-10-0484-01',
    statcan + 't1/tbl1/en/tv.action?pid=1310048401', '2013', '2014-09-11',
    'Provincial percentage of the household population aged 15+ with a family or general physician for routine care.',
    'Historical reference only. Different population and definition from the primary and regular provider surveys.'),
];
