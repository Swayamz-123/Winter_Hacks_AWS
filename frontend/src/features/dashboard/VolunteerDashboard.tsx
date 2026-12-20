import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, MapPin, Truck } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { MetricCard } from '../../components/MetricCard';
import { queryKeys } from '../../utils/queryKeys';
import { MyAssignmentsPanel } from '../pickups/MyAssignmentsPanel';
import { OpenPickupsPanel } from '../pickups/OpenPickupsPanel';
import { listMyAssignments, listOpenPickups } from '../pickups/pickupService';

type VolunteerTab = 'find' | 'assignments';

export function VolunteerDashboard() {
  const [searchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: VolunteerTab = rawTab === 'assignments' ? 'assignments' : 'find';

  const openQuery = useQuery({
    queryKey: queryKeys.openPickups({ region: 'default', sortBy: 'urgency' }),
    queryFn: () => listOpenPickups({ region: 'default', sortBy: 'urgency' }),
  });
  const myQuery = useQuery({
    queryKey: queryKeys.myAssignments,
    queryFn: listMyAssignments,
  });

  const myPickups = myQuery.data?.pickups ?? [];
  const activeCount = myPickups.filter(
    (p) => p.status === 'CLAIMED' || p.status === 'COLLECTED',
  ).length;
  const doneCount = myPickups.filter((p) => p.status === 'DELIVERED').length;

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1 className="page-title">
            {activeTab === 'assignments' ? 'My assignments' : 'Find pickups'}
          </h1>
          <p className="muted-text">
            {activeTab === 'assignments'
              ? 'Follow your claimed runs through collection, delivery, and proof verification.'
              : 'Discover open relief routes on the map and claim bundles atomically.'}
          </p>
        </div>
      </div>

      <div className="metrics-grid tabular-nums">
        <MetricCard
          label="Open Routes"
          value={openQuery.data?.pickups?.length ?? 0}
          hint="Available to claim"
          icon={<MapPin size={15} aria-hidden="true" />}
        />
        <MetricCard
          label="My Active Runs"
          value={activeCount}
          tone={activeCount > 0 ? 'warning' : 'default'}
          hint="Claimed or in transit"
          icon={<Truck size={15} aria-hidden="true" />}
        />
        <MetricCard
          label="Completed Deliveries"
          value={doneCount}
          tone="success"
          hint="Verified drops"
          icon={<CheckCircle2 size={15} aria-hidden="true" />}
        />
      </div>

      {activeTab === 'find' ? <OpenPickupsPanel canClaim /> : <MyAssignmentsPanel />}
    </div>
  );
}
