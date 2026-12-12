import { Link } from 'react-router-dom';
import { allocationUrl, latestPlan, noticeId } from '../../data/permitAllocations';
import { formatNumber } from '../../lib/format';
import { provinceName } from '../../lib/places';
import type { ProvinceCode } from '../../types/contract';
import '../../styles/study.css';

export default function PermitAllocationNote({ province }: { province: ProvinceCode }) {
  const { year, regions } = latestPlan;
  return <div className="study-guidance permit-allocation-note">
    <h3 className="h3">{provinceName(province)} · {year} study permit cap</h3>
    <p>IRCC allocated {formatNumber(regions[province].spaces)} application spaces across {provinceName(province)} for students who need an attestation letter.
      {province === 'NU' && ' IRCC reports no designated post-secondary institutions in Nunavut.'}
      {' '}This figure covers the entire jurisdiction. It cannot tell you how many spaces a campus has left or whether a permit will be approved.</p>
    <p><Link to={allocationUrl(province)}>Compare allocations and check exemptions</Link> · <Link to={'/sources#' + noticeId(year)}>IRCC source</Link></p>
  </div>;
}
