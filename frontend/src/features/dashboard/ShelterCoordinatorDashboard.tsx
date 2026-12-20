import { useQuery } from '@tanstack/react-query';
import { Home } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, SkeletonMetrics } from '../../components/FeedbackStates';
import { MetricCard } from '../../components/MetricCard';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { queryKeys } from '../../utils/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { DemandManagerPanel } from '../shelters/DemandManagerPanel';
import { getShelterDetails, listShelters } from '../shelters/shelterService';

type ShelterTab = 'overview' | 'needs' | 'deliveries';
const VALID_TABS = new Set<ShelterTab>(['overview', 'needs', 'deliveries']);

export function ShelterCoordinatorDashboard() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as ShelterTab | null;
  const activeTab: ShelterTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'overview';

  const [regionInput, setRegionInput] = useState('default');
  const region = useDebouncedValue(regionInput.trim() || 'default', 300);
  const [selectedShelterId, setSelectedShelterId] = useState('');

  const sheltersQuery = useQuery({
    queryKey: queryKeys.shelters(region),
    queryFn: () => listShelters(region),
  });

  const allShelters = sheltersQuery.data?.shelters ?? [];
  const assignedShelters =
    user?.role === 'ADMIN'
      ? allShelters
      : allShelters.filter((s) => user && s.coordinatorIds.includes(user.userId));

  const activeShelterId = assignedShelters.some((s) => s.shelterId === selectedShelterId)
    ? selectedShelterId
    : (assignedShelters[0]?.shelterId ?? '');
  const activeShelter = assignedShelters.find((s) => s.shelterId === activeShelterId);

  const summaryQuery = useQuery({
    queryKey: queryKeys.shelterDetail(activeShelterId),
    queryFn: () => getShelterDetails(activeShelterId),
    enabled: Boolean(activeShelterId),
  });

  const demands = summaryQuery.data?.demands ?? [];
  const totalReq = demands.reduce((s, d) => s + d.requestedQty, 0);
  const totalAlloc = demands.reduce((s, d) => s + d.allocatedQty, 0);
  const totalFul = demands.reduce((s, d) => s + d.fulfilledQty, 0);
  const totalRem = demands.reduce(
    (s, d) => s + Math.max(0, d.requestedQty - (d.allocatedQty + d.fulfilledQty)),
    0,
  );

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1 className="page-title">
            {activeTab === 'needs'
              ? 'Shelter needs'
              : activeTab === 'deliveries'
                ? 'Incoming deliveries'
                : 'Shelter overview'}
          </h1>
          <p className="muted-text">
            Manage item requirements, track allocated bundles, and confirm delivered receipts.
          </p>
        </div>
        <div className="inline-controls">
          <label className="field compact-field">
            <span>Region</span>
            <input
              value={regionInput}
              placeholder="default"
              onChange={(e) => {
                setRegionInput(e.target.value);
                setSelectedShelterId('');
              }}
            />
          </label>
          {assignedShelters.length > 0 && (
            <label className="field compact-field">
              <span>Assigned Shelter</span>
              <select
                value={activeShelterId}
                onChange={(e) => setSelectedShelterId(e.target.value)}
              >
                {assignedShelters.map((s) => (
                  <option key={s.shelterId} value={s.shelterId}>
                    {s.name} (P{s.priority})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {sheltersQuery.isError ? (
        <ErrorState
          title="Unable to load shelters"
          message={sheltersQuery.error instanceof Error ? sheltersQuery.error.message : undefined}
          onRetry={() => void sheltersQuery.refetch()}
        />
      ) : sheltersQuery.isLoading ? (
        <SkeletonMetrics count={4} />
      ) : !activeShelter ? (
        <section className="card">
          <EmptyState
            icon={<Home size={24} />}
            title="No shelters assigned"
            description={`Your account is not linked to a shelter in region "${region}". Ask an administrator to assign you to a shelter.`}
          />
        </section>
      ) : (
        <>
          <div className="metrics-grid tabular-nums">
            <MetricCard
              label="Total Requested"
              value={totalReq}
              hint={`Priority P${activeShelter.priority}`}
              icon={<Home size={15} aria-hidden="true" />}
            />
            <MetricCard label="Committed / Allocated" value={totalAlloc} tone="warning" />
            <MetricCard label="Delivered" value={totalFul} tone="success" />
            <MetricCard
              label="Remaining Unmet"
              value={totalRem}
              tone={totalRem > 0 ? 'danger' : 'success'}
            />
          </div>

          <DemandManagerPanel
            shelterId={activeShelter.shelterId}
            shelterName={activeShelter.name}
            canMutate
          />
        </>
      )}
    </div>
  );
}
