import { usePageTitle } from '../lib/hooks';
import { studyReviewCurrent } from '../lib/studyReview';
import { Link } from 'react-router-dom';
import { ButtonLink } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { LicensingLookup } from '../components/occupation/LicensingLookup';
import { SectionHeader } from '../components/ui/SectionHeader';
import { useJSON } from '../data/useJSON';
import { formatDate } from '../lib/format';
import type { PolicyClaim } from '../types/study';
import '../styles/study.css';

export default function StudyPage() {
  usePageTitle('Study');
  const policies = useJSON<PolicyClaim[]>('study/policies.json');
  return <div className="page study">
    <SectionHeader level={1} title="Study in Canada" dek="Find a designated learning institution and check the rules for your program before applying for a study permit or a post-graduation work permit (PGWP)." />
    <div className="study-actions">
      <ButtonLink to="/study/schools" variant="primary">Find a school</ButtonLink>
      <Link to="/study/costs">Compare tuition and graduate earnings</Link>
      <Link to="/study/students">Explore study permit trends</Link>
      <Link to="/study/allocations">Compare provincial study permit allocations</Link>
      <Link to="/study/fields">Look up a field of study</Link>
      <Link to="/?metric=study_dli_pgwp_count">See listed schools by place on the map</Link>
    </div>
    {policies.loading && <p role="status">Loading official guidance…</p>}
    {policies.error && <EmptyState title="Guidance could not be loaded">Reload this page to try again.</EmptyState>}
    {policies.data?.length === 0 && <EmptyState title="No reviewed guidance in this snapshot" />}
    <div className="study-policies">
      {policies.data?.map(item => <section key={item.id}>
        <h2 className="h3">{item.title}</h2>
        <p>{studyReviewCurrent(item) ? item.text : 'This guidance needs review. Check the current requirements directly with IRCC.'}</p>
        <p className="study-version"><a href={item.url}>IRCC guidance</a> · Source edition {formatDate(item.sourceUpdated)} · Checked {formatDate(item.checkedAt)} · Review due {formatDate(item.reviewDue)}</p>
      </section>)}
      <section>
        <h2 className="h3">Working after graduation</h2>
        <p>Before choosing a program, check the requirements for your occupation in the province or territory where you plan to work.</p>
        <LicensingLookup />
      </section>
    </div>
  </div>;
}
