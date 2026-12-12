import { useState } from 'react';
import { formatCAD } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { payroll, requiredGross, type TaxYear } from '../../model/payroll';
import type { ProvinceCode } from '../../types/contract';
import { Button } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';
import { SegmentedControl } from '../ui/SegmentedControl';
import { NumberField } from './NumberField';

type Props = {
  code?: ProvinceCode;
  spending: number | null;
  household: number;
  apply: (income: number) => void;
};

export function Payroll({ code, spending, household, apply }: Props) {
  const [year, setYear] = useState<TaxYear>(2026);
  const [periods, setPeriods] = useState('26');
  const [salaries, setSalaries] = useState<(number | null)[]>([null]);
  const payrollSource = code === 'NT' ? 'https://gnwt.ca/business-and-economy/business-licences-taxes-and-regulations/payroll-tax'
    : code === 'NU' ? 'https://www.gov.nu.ca/en/taxation-and-insurance/payroll-tax' : null;
  const target = code && spending !== null ? requiredGross(spending, code, year) : null;
  const estimates = salaries.map(s => s !== null && code ? payroll(s, code, year) : null);
  const total = estimates.every(e => e !== null) ? Math.round(estimates.reduce((sum, e) => sum + Math.round(e.annual * 100), 0) / 12) / 100 : null;

  return <div className="payroll">
    <Disclosure summary="Estimate take-home pay and the salary you need" variant="boxed">
      <div className="study-budget">
        {!code ? <p>Choose a place to see payroll estimates.</p> : <>
          <div className="field">
            <span className="label">{provinceName(code)} · Tax year</span>
            <SegmentedControl label="Tax year" options={['2026', '2027'].map(value => ({ value, label: value }))}
              value={String(year)} onChange={value => setYear(Number(value) as TaxYear)} block />
          </div>
          {year === 2027 && <p className="field__hint">The CRA’s 2027 tables include proposed changes that may still need legislative approval.</p>}
          <p role="status">{spending === null ? 'Complete monthly costs to estimate the salary you need.' :
            target === null ? 'Monthly costs exceed the supported salary range.' : <>
              One earner would need about <strong>{formatCAD(target)} gross per year</strong> to cover {formatCAD(spending, 2)} a month. This excludes arrival costs.
            </>}</p>
          <p className="field__hint">Assumes full-year employment and residence here, one job per person, standard pension contributions and basic personal claims. Excludes benefits, extra deductions, family credits and part-year arrivals.</p>
          {payrollSource && <p className="field__hint">Includes a separate <a className="link" href={payrollSource}>territorial payroll tax</a> of 2% on the full gross salary. Use manual take-home pay for work across borders or northern residents deductions.</p>}
          <div className="field">
            <label className="label" htmlFor="pay-frequency">Pay frequency</label>
            <select id="pay-frequency" value={periods} onChange={event => setPeriods(event.target.value)}>
              <option value="52">Weekly (52)</option>
              <option value="26">Every two weeks (26)</option>
              <option value="24">Twice a month (24)</option>
              <option value="12">Monthly (12)</option>
            </select>
          </div>
          {estimates.map((e, i) => <div className="study-budget" key={i}>
            <NumberField label={`Annual gross salary · Person ${i + 1}`} value={salaries[i]}
              onChange={v => setSalaries(prev => prev.map((s, j) => i === j ? v : s))} />
            {e && <>
              <p>Average take-home pay of <strong>{formatCAD(e.annual / Number(periods), 2)}</strong> per paycheque, or {formatCAD(e.annual, 2)} per year.</p>
              <p className="field__hint">Annual deductions include federal tax of {formatCAD(e.federal, 2)}, {provinceName(code)} income tax of {formatCAD(e.provincial, 2)},{payrollSource && <> payroll tax of {formatCAD(e.payrollTax, 2)},</>} {code === 'QC' ? 'QPP' : 'CPP'} of {formatCAD(e.pension, 2)} and EI of {formatCAD(e.insurance, 2)}{code === 'QC' && <>, plus QPIP of {formatCAD(e.parental, 2)}</>}.</p>
            </>}
          </div>)}
          <div>
            {salaries.length < household && <Button size="sm" onClick={() => setSalaries([...salaries, null])}>Add an earner</Button>}
            {salaries.length > 1 && <Button variant="ghost" size="sm" onClick={() => setSalaries(salaries.slice(0, -1))}>Remove last earner</Button>}
          </div>
          {total !== null && <Button onClick={() => apply(total)}>Use {formatCAD(total, 2)} as monthly household income</Button>}
          <p className="field__hint">Paycheques can vary as contributions reach annual limits. Only the monthly total is copied into your budget. It stays fixed when you change places or salaries until you apply a new estimate.</p>
          <p className="field__hint">Based on <a className="link" href="https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jan/t4127-01-27e.pdf">CRA T4127 (2026 and 2027 tables)</a>{code === 'QC' && <> and <a className="link" href={`https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.F-V%28${year}-01%29.pdf`}>Revenu Québec payroll formulas</a></>}.</p>
        </>}
        <p className="field__hint">Check actual deductions with the <a className="link" href="https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html">CRA Payroll Deductions Online Calculator</a>. For Quebec provincial deductions, use the WebRAS link on that page.</p>
      </div>
    </Disclosure>
  </div>;
}
