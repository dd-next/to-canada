import { useState } from 'react';
import { NumberField } from '../budget/NumberField';
import { craGuide, eligibility, familyPrograms, reviewed } from '../../data/familyPrograms';
import { formatCAD } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { childBenefit, type CcbProfile } from '../../model/family';
import type { ProvinceCode } from '../../types/contract';

export default function ChildBenefit({ ages, province }: { ages: number[]; province: ProvinceCode }) {
  const [profile, set] = useState<Omit<CcbProfile, 'ages'>>({
    status: 'unknown', custody: 'full', caregiver: false, taxResident: false, afni: null,
  });
  const result = childBenefit({ ...profile, ages });
  const program = familyPrograms[province];
  return <section id="benefits" className="family-section">
    <div className="family-stack">
      <p className="kicker">July 2026 to June 2027</p>
      <h2 className="h2">Canada Child Benefit</h2>
      <p>Use the ages above for the month you want to model. Check every condition for all {ages.length} {ages.length === 1 ? 'child' : 'children'}. These answers stay on this page.</p>
      <label className="family-check">
        <input type="checkbox" checked={profile.taxResident} onChange={e => set({ ...profile, taxResident: e.target.checked })} />
        I am a Canadian resident for tax purposes.
      </label>
      <label className="family-check">
        <input type="checkbox" checked={profile.caregiver} onChange={e => set({ ...profile, caregiver: e.target.checked })} />
        I live with and am primarily responsible for each child. No Children’s Special Allowance is payable for them.
      </label>
      <label className="field">My status or my partner’s status
        <select value={profile.status} onChange={e => set({ ...profile, status: e.target.value as CcbProfile['status'] })}>
          <option value="unknown">Unconfirmed or other</option>
          <option value="eligible">Qualifying status listed below</option>
          <option value="temporary">Temporary resident meeting both conditions</option>
          <option value="waiting">Temporary resident still waiting</option>
        </select>
      </label>
      <p className="family-note">Qualifying status includes a citizen, permanent resident, protected person or someone registered or entitled to registration under the Indian Act. A pending refugee claim alone is insufficient.</p>
      <p className="family-note">Temporary residents need the previous 18 months in Canada and a valid permit conferring status in month 19. Check your permit wording.</p>
      <label className="field">Time each child lives with me
        <select value={profile.custody} onChange={e => set({ ...profile, custody: e.target.value as CcbProfile['custody'] })}>
          <option value="full">More than 60% for every child</option>
          <option value="shared">Shared custody · 40–60% for every child</option>
          <option value="mixed">Other or mixed arrangements</option>
        </select>
      </label>
      <NumberField label="2025 adjusted family net income (AFNI)" value={profile.afni}
        onChange={afni => set({ ...profile, afni })} hint="Use the CRA definition, including your spouse or common-law partner. Check worldwide income reporting for newcomers." />
    </div>
    <div className="family-stack">
      <div className="family-callout" aria-live="polite">
        <span className="label">Federal estimate · CAD</span>
        {'reason' in result ? <strong>{result.reason}</strong> : <>
          <strong className="family-figure">{formatCAD(result.monthly, 2)} <small>monthly equivalent</small></strong>
          <p>{formatCAD(result.annual, 2)} over 12 months if ages and circumstances stay unchanged.</p>
          <p>{formatCAD(result.maximum)} maximum less {formatCAD(result.reduction, 2)} for income{profile.custody === 'shared' && ', then halved for shared custody'}.</p>
          {result.lumpSum && <p>Amounts under $20 per month are generally paid as one lump sum.</p>}
        </>}
      </div>
      <p>The CRA determines eligibility. Payments start no earlier than the month after eligibility begins. Both partners must file annual returns to keep receiving payments. The estimate excludes disability supplements and provincial payments.</p>
      <p><a className="link" href={eligibility}>Check eligibility</a>{' · '}<a className="link" href={craGuide}>CRA guide and income calculation</a></p>
      <h3 className="h3">Support in {provinceName(province)}</h3>
      <p>{program.benefit}</p>
      <p><a className="link" href={program.benefitUrl}>Check local benefit rules</a> · Reviewed {reviewed}</p>
      <p className="family-note">Benefits are excluded from the budget. Confirm eligibility and payment dates before relying on them.</p>
    </div>
  </section>;
}
