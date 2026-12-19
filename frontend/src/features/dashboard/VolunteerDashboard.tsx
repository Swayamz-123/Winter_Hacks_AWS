import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, MapPin, Truck } from 'lucide-react';
import { MetricCard } from '../../components/MetricCard';
import { queryKeys } from '../../utils/queryKeys';
import { MyAssignmentsPanel } from '../pickups/MyAssignmentsPanel';
import { OpenPickupsPanel } from '../pickups/OpenPickupsPanel';
import { listMyAssignments, listOpenPickups } from '../pickups/pickupService';

export function VolunteerDashboard() {
  const openQuery = useQuery({
    queryKey: queryKeys.openPickups({ region: 'default', sortBy: 'urgency' }),
    queryFn: () => listOpenPickups({ region: 'default', sortBy: 'urgency' }),
  });
  const myQuery = useQuery({
    queryKey: queryKeys.myAssignments,
    queryFn: listMyAssignments,
  });

  const myPickups = myQuery.data?.pickups ?? [];
  const activeCount = myPickups.filter((p) => p.status === 'CLAIMED' || p.status === 'COLLECTED').length;
  const doneCount = myPickups.filter((p) => p.status === 'DELIVERED').length;

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1 className="ts-title">Volunteer dispatch</h1>
          <p className="muted-text">
            Discover open winter relief routes on the map, claim bundles atomically, and upload
            delivery proof.
          </p>
        </div>
      </div>

      <div className="metrics-grid tabular-nums">
        <MetricCard
          label="Open Routes"
          value={openQuery.data?.pickups?.length ?? 0}
          hint="Ready to claim"
          icon={<MapPin size={16} aria-hidden="true" />}
        />
        <MetricCard
          label="My Active Runs"
          value={activeCount}
          tone={activeCount > 0 ? 'warning' : 'default'}
          hint="Claimed or in transit"
          icon={<Truck size={16} aria-hidden="true" />}
        />
        <MetricCard
          label="Completed Deliveries"
          value={doneCount}
          tone="success"
          hint="Thank you for helping!"
          icon={<CheckCircle2 size={16} aria-hidden="true" />}
        />
      </div>

      <OpenPickupsPanel canClaim />
      <MyAssignmentsPanel />
    </div>
  );
}
