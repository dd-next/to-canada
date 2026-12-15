import { useState } from 'react';
import { formatCAD } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { payroll, requiredGross, type TaxYear } from '../../model/payroll';
import type { Earner } from '../../model/firstYear';
import type { ProvinceCode } from '../../types/contract';
import { Button } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';
import { Select } from '../ui/Select';
import { SegmentedControl } from '../ui/SegmentedControl';
import { NumberField } from './NumberField';
import type { Scenario } from './scenario';

type Props = {
  code?: ProvinceCode;
  spending: number | null;
  scenario: Scenario;
  total: number | null;
  patch: (changes: Partial<Scenario>) => void;
};

const paidMonths = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i ? 'Month ' + (i + 1) : 'Month 1 · arrival' }));

export function Payroll({ code, spending, scenario: s, total, patch }: Props) {
  const [periods, setPeriods] = useState('26');
  const { taxYear: year, earners } = s;
  const salaried = earners.length > 0;
  const payrollSource = code === 'NT' ? 'https://gnwt.ca/business-and-economy/business-licences-taxes-and-regulations/payroll-tax'
    : code === 'NU' ? 'https://www.gov.nu.ca/en/taxation-and-insurance/payroll-tax' : null;
  const target = code && spending !== null ? requiredGross(spending, code, year) : null;
  const estimates = earners.map(e => e.gross !== null && code ? payroll(e.gross, code, year) : null);
  const update = (index: number, changes: Partial<Earner>) =>
    patch({ earners: earners.map((e, i) => i === index ? { ...e, ...changes } : e) });
  const adults = s.household - (s.childCount ?? 0);

  return <div className="payroll budget__sub">
    <h3 className="label">Household income</h3>
    <SegmentedControl label="Income method" block
      options={[{ value: 'manual', label: 'Monthly net pay' }, { value: 'gross', label: 'Annual salaries' }]}
      value={salaried ? 'gross' : 'manual'} onChange={value => {
        if ((value === 'gross') !== salaried) patch({ earners: salaried ? [] : [{ gross: null, startMonth: s.incomeStartMonth }],
          income: null, incomeStartMonth: 1 });
      }} />
    <p className="field__hint">Changing methods clears previous pay entries. Count the first month with a full paycheque as the first paid month.</p>
    {!salaried ? <div className="budget__lines">
      <NumberField label="Household take-home income per month (net, after tax)" value={s.income}
        onChange={income => patch({ income })} hint="Fixed across cities. Enter 0 to model a year without income." />
      <Select label="First paid month" value={String(s.incomeStartMonth)} options={paidMonths}
        onChange={v => patch({ incomeStartMonth: Number(v) })} />
    </div> : <>
      {earners.map((e, i) => <div key={i} className="budget__lines">
        <NumberField required label={`Annual gross salary · Person ${i + 1}`} value={e.gross}
          onChange={gross => update(i, { gross })} hint={estimates[i] && `${formatCAD(estimates[i].monthly, 2)} net per month`} />
        <Select label={`First paid month · Person ${i + 1}`} value={String(e.startMonth)} options={paidMonths}
          onChange={v => update(i, { startMonth: Number(v) })} />
      </div>)}
      <div className="budget__actions">
        {earners.length < adults && <Button size="sm" onClick={() => patch({ earners: [...earners, { gross: null, startMonth: 1 }] })}>Add an earner</Button>}
        {earners.length > 1 && <Button size="sm" variant="ghost" onClick={() => patch({ earners: earners.slice(0, -1) })}>Remove last earner</Button>}
      </div>
      {adults === 1 && <p className="field__hint">To add a second earner, choose a household with at least two adults.</p>}
      <div className="budget__lines">
        <div className="field">
          <span className="label">Tax year</span>
          <SegmentedControl label="Tax year" options={['2026', '2027'].map(value => ({ value, label: value }))}
            value={String(year)} onChange={value => patch({ taxYear: Number(value) as TaxYear })} block />
        </div>
        <p role="status">{!code ? 'Choose a place to see payroll estimates.' : total === null ? 'Enter each salary to estimate pay.'
          : <><strong>{formatCAD(total, 2)} net per month</strong> in {provinceName(code)} once all jobs start. Taxes update for each city.</>}</p>
      </div>
      {year === 2027 && <p className="field__hint">The CRA’s 2027 tables include proposed changes that may still need legislative approval.</p>}
      <p className="field__hint">Annualized withholding for regular employment. Start dates affect cash flow only. Your first tax return may differ.</p>
    </>}
    <Disclosure summary={`Salary needed and payroll details · ${year}`} variant="boxed">
      <div className="study-budget">
        {!code ? <p>Choose a place to see payroll estimates.</p> : <>
          <p role="status">{spending === null ? 'Complete monthly costs to estimate the salary you need.' :
            target === null ? 'Monthly costs exceed the supported salary range.' : <>
              One earner in {provinceName(code)} would need about <strong>{formatCAD(target)} gross per year</strong> to cover {formatCAD(spending, 2)} a month. This excludes arrival costs.
            </>}</p>
          <p className="field__hint">Assumes full-year employment and residence here, one job per person, standard pension contributions and basic personal claims. Excludes benefits, extra deductions, family credits and part-year arrivals.</p>
          {payrollSource && <p className="field__hint">Includes a separate <a className="link" href={payrollSource}>territorial payroll tax</a> of 2% on the full gross salary. Use manual take-home pay for work across borders or northern residents deductions.</p>}
          {salaried && <Select label="Pay frequency" value={periods} onChange={setPeriods}
            options={[{ value: '52', label: 'Weekly (52)' }, { value: '26', label: 'Every two weeks (26)' },
              { value: '24', label: 'Twice a month (24)' }, { value: '12', label: 'Monthly (12)' }]} />}
          {estimates.map((e, i) => e && <div className="study-budget" key={i}>
            <p>Person {i + 1} · Average take-home pay of <strong>{formatCAD(e.annual / Number(periods), 2)}</strong> per paycheque, or {formatCAD(e.annual, 2)} per year.</p>
            <p className="field__hint">Annual deductions include federal tax of {formatCAD(e.federal, 2)}, {provinceName(code)} income tax of {formatCAD(e.provincial, 2)},{payrollSource && <> payroll tax of {formatCAD(e.payrollTax, 2)},</>} {code === 'QC' ? 'QPP' : 'CPP'} of {formatCAD(e.pension, 2)} and EI of {formatCAD(e.insurance, 2)}{code === 'QC' && <>, plus QPIP of {formatCAD(e.parental, 2)}</>}.</p>
          </div>)}
          <p className="field__hint">Paycheques can vary as contributions reach annual limits. Based on <a className="link" href="https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jan/t4127-01-27e.pdf">CRA T4127 (2026 and 2027 tables)</a>{code === 'QC' && <> and <a className="link" href={`https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.F-V%28${year}-01%29.pdf`}>Revenu Québec payroll formulas</a></>}.</p>
        </>}
        <p className="field__hint">Check actual deductions with the <a className="link" href="https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html">CRA Payroll Deductions Online Calculator</a>. For Quebec provincial deductions, use the WebRAS link on that page.</p>
      </div>
    </Disclosure>
  </div>;
}
