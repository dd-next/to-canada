import { useState } from 'react';
import { formatCAD } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { depositLimit, depositRules } from '../../model/deposits';
import { drivingCost, fares, moveInRent, powerExample, reviewDate } from '../../model/localCosts';
import type { Place, ProvinceCode } from '../../types/contract';
import { Button } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';
import { NumberField } from './NumberField';
import { MAX_AMOUNT, type RentInfo, type Scenario } from './scenario';

type Editable = { scenario: Scenario; patch: (changes: Partial<Scenario>) => void };

export function DepositControl({ scenario: s, patch, code, rent }: Editable & { code?: ProvinceCode; rent: number | null }) {
  const rule = code && depositRules[code];
  const amount = depositLimit(code, rent);
  return <div className="budget__sub">
    <h3 className="label">Deposit for a monthly lease{code && ' · ' + provinceName(code)}</h3>
    {rule ? <p>{rule.note}{' '}<a className="link" href={rule.url}>Tenancy rules</a> · Checked {reviewDate}.</p>
      : <p>{code ? 'No verified deposit limit here. Confirm the terms of your lease.' : 'Choose a place to look for a deposit limit.'}</p>}
    {(rule || s.autoDeposit) && <>
      <label><input type="checkbox" checked={s.autoDeposit} onChange={event => patch({ autoDeposit: event.target.checked })} />{' '}
        Reserve the local maximum{amount !== null && ' · ' + formatCAD(amount, 2)}</label>
      <p className="field__hint">This replaces a manual deposit across all cities and sets aside the full amount up front.
        {' '}The estimate assumes a standard market rental, with no separate pet or service deposits and no refund in year one.</p>
      {s.autoDeposit && amount === null && <p role="status">{rule ? 'Enter rent to estimate the deposit.' : 'Turn off the reserve and enter the actual deposit to complete the budget.'}</p>}
    </>}
  </div>;
}

export function MoveInRents({ placeId, info, apply }: { placeId: string | null; info: RentInfo; apply: (amount: number) => void }) {
  const local = moveInRent(placeId, info);
  if (!local) return null;
  return <div className="budget__sub">
    <h3 className="label">{info.sourced ? 'New tenants' : 'Local reference'} · {info.unit}</h3>
    <p><strong>{formatCAD(local.value)} per month</strong> · {local.note} Check new listings before you move.</p>
    <p className="field__hint"><a className="link" href={local.url}>{local.source}</a> · Checked {local.checked}.
      {' '}Choosing this amount saves a personal rent input for the selected place, unit and series. Published comparisons stay unchanged.</p>
    {info.value !== local.value && <div><Button size="sm" onClick={() => apply(local.value)}>Use {formatCAD(local.value)} as my rent</Button></div>}
  </div>;
}

export function PriceExamples({ place, scenario: s, patch }: Editable & { place: Place | null }) {
  const [usage, setUsage] = useState<number | null>(500);
  const power = place && powerExample(place.id, place.province);
  const transit = place && fares[place.id];
  return <Disclosure summary="Check transit, power and phone prices" variant="boxed">
    <div className="study-budget">
      <p className="field__hint">Monthly price examples checked {reviewDate}. Confirm your address, rates and taxes. Replace the matching line to avoid counting a service twice. Copied amounts stay fixed across cities.</p>
      {transit ? <div>
        <p><a className="link" href={transit.url}>{transit.name}</a> · {formatCAD(transit.amount, 2)} per adult. {transit.note}</p>
        <button type="button" className="linkbtn" onClick={() => patch({ itemizedTransport: true, user: { ...s.user, transit: transit.amount } })}>
          Use one fare plan and itemize transport
        </button>
      </div> : <p className="field__hint">No transit fare verified for this selection. Enter your own under Transit and car.</p>}
      {power ? <div className="budget__lines">
        <NumberField label="Electricity use per month (kWh)" prefix="" value={usage} onChange={setUsage}
          hint={usage !== null && <strong>Example cost · {formatCAD(power.estimate(usage), 2)}</strong>} />
        <p><a className="link" href={power.url}>{power.name}</a> · {power.note} Add the total billed separately under utilities.</p>
      </div> : <p className="field__hint">No electricity tariff verified for this selection. Enter the amount billed separately under utilities.</p>}
      <p>Provider examples · <a className="link" href="https://fizz.ca/en/mobile">Fizz mobile</a> starts at $20 per line in its service area.
        {' '}Check plan allowances and coverage in Alberta, BC, Manitoba, Ontario and Quebec.</p>
      <p><a className="link" href="https://fizz.ca/en/internet">Fizz home internet</a> starts at $45 plus tax for 60 Mbps where offered.
        {' '}Modem rental and self-installation included. Assisted installation costs extra.
        {' '}Confirm address availability and local pricing before replacing Phone and internet.</p>
    </div>
  </Disclosure>;
}

export function DrivingEstimate({ scenario: s, patch }: Editable) {
  const [km, distance] = useState<number | null>(null);
  const [litres, efficiency] = useState<number | null>(null);
  const [price, fuel] = useState<number | null>(null);
  const [extras, fixed] = useState<number | null>(null);
  const total = km === null || litres === null || price === null || extras === null ? null : drivingCost(km, litres, price, extras);
  return <Disclosure summary="Estimate fuel, parking and maintenance" variant="boxed">
    <div className="study-budget">
      <p className="field__hint">Monthly kilometres × litres per 100 km ÷ 100 × price per litre, plus parking and maintenance. Add the car payment and insurance separately.</p>
      <div className="budget__lines">
        <NumberField label="Kilometres per month" prefix="" value={km} onChange={distance} />
        <NumberField label="Litres per 100 km" prefix="" value={litres} onChange={efficiency} />
        <NumberField label="Fuel price per litre" value={price} onChange={fuel} />
        <NumberField label="Parking and maintenance per month" value={extras} onChange={fixed} />
      </div>
      {total !== null && (total > MAX_AMOUNT ? <p role="alert">Enter a lower monthly estimate.</p> :
        <div><Button size="sm" onClick={() => patch({ user: { ...s.user, driving: total } })}>Use {formatCAD(total, 2)} for driving</Button></div>)}
      <p className="field__hint">Only the copied total is saved. It applies across cities.</p>
    </div>
  </Disclosure>;
}
