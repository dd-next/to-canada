import { SupplementChecks, supplementalChecks } from '../components/sources/SupplementChecks';
import { PRODUCT } from '../config';
import { useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useExplorer } from '../data/explorer';
import { safetyCoverage, safetyFreshness } from '../data/safety';
import { CoverageMatrix } from '../components/sources/CoverageMatrix';
import { FreshnessTable, SourceChecks } from '../components/sources/FreshnessTable';
import type { Citation } from '../components/sources/checks';
import { SourceRegistry } from '../components/sources/SourceRegistry';
import { IndicatorHistory } from '../components/sources/IndicatorHistory';
import { Badge } from '../components/ui/Badge';
import { SectionHeader } from '../components/ui/SectionHeader';
import { CalcBadge } from '../components/budget/Provenance';
import { usePageTitle } from '../lib/hooks';
import { formatDate } from '../lib/format';
import '../styles/sources.css';
import { useJSON } from '../data/useJSON';
import type { SourceCheck, RefreshStatus } from '../types/contract';

export default function SourcesPage() {
  usePageTitle('Sources & methods');
  const core = useExplorer();
  const built = core.manifest.builtAt;
  const checks = useJSON<SourceCheck[]>('freshness-checks.json');
  const entries = useMemo(() => checks.data && [...checks.data, ...supplementalChecks()], [checks.data]);
  const refresh = useJSON<RefreshStatus>('refresh-status.json');
  const citations = useJSON<Record<string, Citation>>('manual-checks.json');
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    let id: string;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id);
      target?.scrollIntoView({ block: 'start' });
      if (target?.matches('article.src')) target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, checks.data, citations.data, refresh.data]);
  return (
    <div className="page srcpage">
      <SectionHeader
        level={1}
        kicker="Sources and methods"
        title="Where the numbers come from"
        dek={`This registry covers the statistical snapshot used by ${PRODUCT.name}. The jobs, immigration updates, LMIA and services directories report their own sources separately.`}
      />
      <nav className="srcpage__toc" aria-label="On this page">
        <a href="#freshness">Data freshness</a>
        <a href="#registry">Source registry</a>
        <a href="#coverage">Coverage</a>
        <a href="#methods">Methods</a>
        <a href="#refresh">Refresh the data</a>
      </nav>
      <p className="srcpage__built">
        Snapshot built {formatDate(built)} · {core.sources.length} sources · {core.places.length} places · {core.observations.length.toLocaleString('en-CA')} observations
      </p>

      <p>
        Statistics are scheduled every Monday. <Link className="link" to="/jobs">Job listings</Link> and{' '}
        <Link className="link" to="/immigration/updates">immigration notices and draws</Link> have separate six-hour checks.
      </p>

      {core.manifest.freshness && core.manifest.freshness.length > 0 && (
        <section id="freshness" className="srcpage__sec" aria-labelledby="freshness-h">
          <h2 id="freshness-h" className="h2">
            Data freshness
          </h2>
          <p className="srcpage__lede">
            The newest period in this snapshot for each kind of data, the date its publisher released it, and when we retrieved it. The weekly pipeline checks supported releases. Fixed editions and sources requiring manual review are listed separately below.
          </p>
          <FreshnessTable entries={[...core.manifest.freshness, safetyFreshness]} />
          {checks.loading && <p role="status">Loading publisher checks…</p>}
          {checks.error && <p role="status">Publisher check results are unavailable; snapshot dates above remain unchanged.</p>}
          {refresh.error && <p role="status">Snapshot update diagnostics could not be loaded.</p>}
          {entries && <SourceChecks entries={entries} refresh={refresh.data} />}
          <SupplementChecks />
          <IndicatorHistory />
        </section>
      )}

      <section id="registry" className="srcpage__sec" aria-labelledby="registry-h">
        <h2 id="registry-h" className="h2">
          Source registry
        </h2>
        <p className="srcpage__lede">Each record identifies the edition we read, its coverage, licence and transformations. The publisher checks above show when that edition was last compared with the official source.</p>
        <p>“Retrieved” shows when we obtained the data in this snapshot. On Tuesdays and Fridays we compare readable citations with their previous copies, including <Link className="link" to="/immigration/updates">immigration program requirements</Link>. A content match cannot verify eligibility, fees or other policy details. A failed check keeps the date of the last readable copy.</p>
        {citations.loading && <p role="status">Loading citation comparisons…</p>}
        {citations.error && <p role="status">Citation checks are unavailable. Consult the publisher directly.</p>}
        <SourceRegistry key={hash} sources={core.sources} observations={core.observations} checks={entries} citations={citations.data} />
      </section>

      <section id="coverage" className="srcpage__sec" aria-labelledby="coverage-h">
        <h2 id="coverage-h" className="h2">
          What is covered
        </h2>
        <p className="srcpage__lede">Coverage differs by place: smaller centres and the territories often have fewer published values. Gaps are shown as gaps, never filled in.</p>
        <CoverageMatrix core={core} />
      </section>

      <section id="methods" className="srcpage__sec" aria-labelledby="methods-h">
        <h2 id="methods-h" className="h2">
          Methods and cautions
        </h2>
        <div className="srcpage__methods prose">
          <h3>Geography</h3>
          <p>
            Check the geography on each measure. Municipal figures such as the 2021 population count refer to the principal census subdivision (CSD). For Toronto, that means the City of Toronto. Other measures cover the wider Toronto census metropolitan area (CMA). Searches for Mississauga or Markham open the Toronto profile. Neither has a separate profile here.
          </p>
          <p>
            Smaller centres may use census agglomerations. Iqaluit uses its municipal boundary for population estimates. Ottawa and Gatineau are the Ontario and Quebec parts of one CMA. We use part-level figures where available and label whole-CMA values when we use them.
          </p>
          <p>
            Job Bank wages refer to the primary economic region for each place. Provincial, regional and weather station layers compare values at their own geographic level. Places sharing that geography share the same value.
          </p>
          <h3>Comparing places in Find My City</h3>
          <p>Budget results require a complete household scenario. Missing optional measures earn zero points and keep their original weight.
            Census comparisons use one published share at a time. The 30% threshold uses positive 2020 household income before tax
            and 2021 shelter costs for owners and renters outside farms and reserves. Regional filters require evidence for the named area.</p>
          <h3 id="community-safety">Community safety</h3>
          <p>
            Statistics Canada weights police-reported offences using court sentences and adjusts for residents.
            Canada in 2006 is the base of 100. The national benchmark is the published Canadian index.
            Annual changes use the publisher’s percentages before rounding. The map and comparison table keep
            policing metropolitan areas and province or territory totals separate. Police service records appear
            only in profiles, under the service’s own name. Boundaries, tourism and reporting practices affect
            comparisons. These data cannot establish safety on a particular street.
          </p>
          <p>
            All ten provinces and three territories have figures. {safetyCoverage.metros} profiles link to a policing
            metropolitan area and {safetyCoverage.services} offer separate service area figures. Ottawa and Gatineau share
            the full metropolitan area on the map. The profiles also show each provincial part. Potential undercounts
            in Kingston and Saint John are excluded from colour scales and Find My City.
          </p>
          <h3>Missing data</h3>
          <p>
            If a source does not publish a value, or suppresses it for confidentiality or reliability, it stays missing and the reason is shown. We do not fill gaps with zeros, averages or estimates from other places. Rankings and “best/worst” marks use only values for the same period and the same kind of geography.
          </p>
          <h3>Campuses and fields of study</h3>
          <p>
            We match the province and city in each IRCC row to a 2021 census subdivision, keeping the published campus and PGWP notes together.
            Each area counts a school number once. An institution listing cannot establish an individual program’s eligibility.
            Census table 98-10-0403-01 links occupations to four-digit fields of workers’ highest credentials across Canada.
            The six-digit IRCC classes share those fields. The Census does not identify an exact program, school or licence.
          </p>
          <h3>Study permits by school location</h3>
          <p>
            IRCC counts permits that took effect, including renewals. A suppressed monthly cell represents zero to five holders.
            The lower city bound counts schools whose listed campuses all fall inside the area. The upper bound also includes the full
            volume of schools with campuses both inside and outside it. The same directory edition supplies the campus locations for
            earlier years. Students may live elsewhere.
          </p>
          <h3>Professional licensing</h3>
          <p>
            Licensing follows the province or territory of practice. We review regulatory directories, local authorities and the
            Statistics Canada NOC 2021 employment requirements by hand. A NOC can cover multiple jobs. A protected title,
            mandatory registration and voluntary certification have different consequences. Fees and waiting periods describe
            named steps only. Check current rules and exemptions with the regulator. Missing details do not mean a requirement is waived.
          </p>
          <h3>Wages are not take-home pay</h3>
          <p>
            Job Bank wages are <em>gross</em> wages of people employed in an occupation, before income tax and deductions.
            Hourly medians become monthly gross pay assuming 37.5 paid hours a week × 52 weeks ÷ 12.
            Budget accepts a fixed monthly take-home amount or estimates deductions separately for each annual salary in each province and territory.
            The first-year projection applies your start dates to those monthly estimates. Actual paycheques and tax returns can differ.
          </p>
          <h3>Asking rent, paid rent and the CMHC survey</h3>
          <p>
            Find My City, Budget and Compare start with quarterly asking rents from online listings. You can choose the October CMHC survey instead.
            It averages rents across purpose-built rental buildings with three or more units, including long-standing tenants and vacant units.
            A new lease may cost more. Statistics Canada’s separate paid rent series averages three quarters.
          </p>
          <p>
            Each budget uses one rent source or your own amount. Missing figures stay empty. A regional rent can inform a budget for a municipality
            inside that area. The survey area and period appear with the price. Broader areas do not enter municipal rent rankings.
          </p>
          <h3>Household income and housing affordability</h3>
          <p>
            The 2021 Census uses 2020 income and 2021 shelter costs for each principal municipality.
            Statistics Canada publishes separate shares of eligible households, renters and owners spending at least 30% of positive before-tax income.
            The 25% sample excludes farms and reserves. Core housing need also requires a shelter-cost ratio under 100% for assessment.
            Profile comparisons and Budget examples subtract a separate cost from median after-tax household income divided by twelve.
            These illustrations cannot measure the median balance of actual renters or current affordability.
          </p>
          <h3>Price changes versus price levels</h3>
          <p>
            The Consumer Price Index measures how prices changed over time in each area. It says nothing about how expensive one place is compared with another. Use rent and basket values to compare levels, and CPI only to see change.
          </p>
          <h3>Cost benchmark (MBM)</h3>
          <p>
            The Market Basket Measure is Statistics Canada’s cost of a modest basket of food, clothing, transportation, shelter and other necessities, published for a reference household of four people, or five in Nunavut. For the Budget page we exclude the shelter component, because rent is entered separately, and scale the others to your household with the square-root equivalence scale (cost for n people = reference cost × √(n ÷ reference household size)). It is a benchmark, not a forecast of what you would spend.
          </p>
          <h3>Immigration statistics and programs</h3>
          <p>
            Permanent-resident admissions and retention figures describe what happened to people who already immigrated; they are context for a place, not a promise about your own prospects. The Immigration directory summarises official program pages and links to them. It is reference information, not legal advice or an eligibility assessment; a status is shown only when it was verified on an official page on the date shown.
          </p>
          <h3>How assumptions are labelled</h3>
          <ul className="srcpage__legend">
            <li>
              <Badge variant="sourced" /> Read directly from an official source.
            </li>
            <li>
              <Badge variant="estimate" /> Derived from an official benchmark with an assumption we show.
            </li>
            <li>
              <CalcBadge /> A formula applied to sourced inputs, stated beside the result.
            </li>
            <li>
              <Badge variant="user" /> Typed by you; kept only in your browser unless you share a link.
            </li>
            <li>
              <Badge variant="regional" /> Measured for a broader area than the place.
            </li>
          </ul>
        </div>
      </section>

      <section id="refresh" className="srcpage__sec" aria-labelledby="refresh-h">
        <h2 id="refresh-h" className="h2">
          How to refresh the data
        </h2>
        <div className="prose">
          <p>
            The app reads a snapshot in <code>public/data/</code> built by the pipeline in <code>pipeline/</code>. From the repository root:
          </p>
          <pre className="srcpage__code">{`npm run data:refresh -- --weekly-cities   # update statistics and scheduled cities
python3 -I pipeline/refresh_supplements.py   # check local, regional and study data
npm run data:build     # rebuild the snapshot from data/processed/ only
npm run data:check     # validate the snapshot against the data contract
npm run data:freshness # compare each source with the publisher's latest release`}</pre>
          <p>
            A failed statistical import or validation keeps the previous snapshot and its original retrieval dates. Individual weekly municipal imports can retain a city while others update. Set <code>NORTHWARD_REFRESH=1</code> to force fresh downloads instead of using cached files.
          </p>
        </div>
      </section>
    </div>
  );
}
