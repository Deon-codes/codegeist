import { App as DriftDashboard } from '../../../project-drift/src/dashboard/App';
import { dashboardProject, dashboardRetrievedAt } from '../../../project-drift/src/dashboard/mock-report';
import { PageHeader } from '../components/ui';
import { formatDate } from '../engine/format';
import './drift.css';

/** Member 4's dashboard, unchanged. drift.css replaces its stylesheet so it matches the other pages. */
export function DriftPage() {
  return (
    <div className="mx-auto max-w-[1440px] px-6 pb-10">
      <PageHeader title="Drift Intelligence" subtitle={`${dashboardProject.name} · Evidence as of ${formatDate(dashboardRetrievedAt.slice(0, 10))} · Demo data, source links are placeholders`} />
      <div className="drift"><DriftDashboard /></div>
    </div>
  );
}
