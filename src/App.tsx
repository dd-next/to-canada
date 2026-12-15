import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { CoreProvider, useCoreState } from './data/core';
import Layout from './components/Layout';
import HubLayout, { LegacyRedirect } from './components/HubLayout';

// Only the map needs its projection, geometry and interaction code. Start that request
// alongside core data on a direct visit, leaving Jobs and other deep links independent.
const loadMap = () => import('./pages/ExplorePage');
if (window.location.pathname === import.meta.env.BASE_URL) void loadMap().catch(() => undefined);
const ExplorePage = lazy(loadMap);

const PlacePage = lazy(() => import('./pages/PlacePage'));
const NeighbourhoodsPage = lazy(() => import('./pages/NeighbourhoodsPage'));
const FinderPage = lazy(() => import('./pages/FinderPage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const BudgetPage = lazy(() => import('./pages/BudgetPage'));
const PlanPage = lazy(() => import('./pages/PlanPage'));
const FamilyPage = lazy(() => import('./pages/FamilyPage'));
const CareerExplorerPage = lazy(() => import('./pages/CareerExplorerPage'));
const ImmigrationExplorerPage = lazy(() => import('./pages/ImmigrationExplorerPage'));
const InsightsPage = lazy(() => import('./pages/InsightsPage'));
const InsightPage = lazy(() => import('./pages/InsightPage'));
const ImmigrationPage = lazy(() => import('./pages/ImmigrationPage'));
const ExpressEntryPage = lazy(() => import('./pages/ExpressEntryPage'));
const ExpressEntryRoundsPage = lazy(() => import('./pages/ExpressEntryRoundsPage'));
const UpdatesPage = lazy(() => import('./pages/UpdatesPage'));
const LmiaPage = lazy(() => import('./pages/LmiaPage'));
const JobsPage = lazy(() => import('./pages/JobsPage'));
const StudyAllocationsPage = lazy(() => import('./pages/StudyAllocationsPage'));
const StudyCostsPage = lazy(() => import('./pages/StudyCostsPage'));
const StudyPage = lazy(() => import('./pages/StudyPage'));
const StudyStudentsPage = lazy(() => import('./pages/StudyStudentsPage'));
const StudyFieldsPage = lazy(() => import('./pages/StudyFieldsPage'));
const StudySchoolsPage = lazy(() => import('./pages/StudySchoolsPage'));
const OccupationPage = lazy(() => import('./pages/OccupationPage'));
const ServicesPage = lazy(() => import('./pages/ServicesPage'));
const ServicesUpdatesPage = lazy(() => import('./pages/ServicesUpdatesPage'));
const ServicesSourcesPage = lazy(() => import('./pages/ServicesSourcesPage'));
const SourcesPage = lazy(() => import('./pages/SourcesPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function Gate({ children }: { children: React.ReactNode }) {
  const s = useCoreState();
  if (s.status === 'loading') return <div className="app-status" role="status">Loading official data…</div>;
  if (s.status === 'error')
    return (
      <div className="app-status" role="alert">
        The data snapshot could not be loaded ({s.error.message}). Run <code>npm run data:build</code> and reload.
      </div>
    );
  return <>{children}</>;
}

export default function App() {
  return (
    <CoreProvider>
      <Layout>
        <Gate>
          <Suspense fallback={<div className="app-status" role="status">Loading…</div>}>
            <Routes>
              <Route path="/" element={<ExplorePage />} />
              <Route path="/place/:placeId" element={<PlacePage />} />
              <Route path="/place/:placeId/neighbourhoods" element={<NeighbourhoodsPage />} />
              <Route path="/place/:placeId/neighbourhoods/:neighbourhoodId" element={<NeighbourhoodsPage />} />
              <Route path="/find-my-city" element={<FinderPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/jobs" element={<JobsPage />} />
              <Route path="/jobs/careers" element={<CareerExplorerPage />} />
              <Route path="/jobs/occupation/:noc" element={<OccupationPage />} />
              <Route path="/budget" element={<BudgetPage />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/family" element={<FamilyPage />} />
              <Route path="/study" element={<HubLayout section="study" />}>
                <Route index element={<StudyPage />} />
                <Route path="schools" element={<StudySchoolsPage />} />
                <Route path="fields" element={<StudyFieldsPage />} />
                <Route path="students" element={<StudyStudentsPage />} />
                <Route path="allocations" element={<StudyAllocationsPage />} />
                <Route path="costs" element={<StudyCostsPage />} />
              </Route>
              <Route path="/insights" element={<InsightsPage />} />
              <Route path="/insights/:insightId" element={<InsightPage />} />
              <Route path="/immigration" element={<HubLayout section="immigration" />}>
                <Route index element={<LegacyRedirect to="/immigration/programs" />} />
                <Route path="programs" element={<ImmigrationPage />} />
                <Route path="explorer" element={<ImmigrationExplorerPage />} />
                <Route path="study" element={<StudySchoolsPage immigration />} />
                <Route path="allocations" element={<StudyAllocationsPage />} />
                <Route path="express-entry" element={<ExpressEntryPage />} />
                <Route path="express-entry/rounds" element={<ExpressEntryRoundsPage />} />
                <Route path="updates" element={<UpdatesPage />} />
                <Route path="lmia" element={<LmiaPage />} />
              </Route>
              <Route path="/express-entry" element={<LegacyRedirect to="/immigration/express-entry" />} />
              <Route path="/updates" element={<LegacyRedirect to="/immigration/updates" />} />
              <Route path="/services" element={<HubLayout section="services" />}>
                <Route index element={<ServicesPage />} />
                <Route path="updates" element={<ServicesUpdatesPage />} />
                <Route path="sources" element={<ServicesSourcesPage />} />
              </Route>
              <Route path="/sources" element={<SourcesPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </Gate>
      </Layout>
    </CoreProvider>
  );
}
