import { useQuery } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { queryKeys } from '../../utils/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { listCenters } from '../centers/centerService';
import { InventoryPanel } from '../inventory/InventoryPanel';
import { listCenterPickups } from '../pickups/pickupService';

export function CenterManagerDashboard() {
  const { user } = useAuth();
  const [region, setRegion] = useState('default');
  const [selectedCenterId, setSelectedCenterId] = useState('');

  const centersQuery = useQuery({
    queryKey: queryKeys.centers(region),
    queryFn: () => listCenters(region),
  });

  const allCenters = centersQuery.data?.centers ?? [];
  const managedCenters =
    user?.role === 'ADMIN'
      ? allCenters
      : allCenters.filter((c) => user && c.managerIds.includes(user.userId));

  const activeCenterId = selectedCenterId || managedCenters[0]?.centerId || '';
  const activeCenter = managedCenters.find((c) => c.centerId === activeCenterId);

  const pickupsQuery = useQuery({
    queryKey: queryKeys.centerPickups(activeCenterId),
    queryFn: () => listCenterPickups(activeCenterId),
    enabled: Boolean(activeCenterId),
    refetchInterval: 12_000,
  });

  const outgoingPickups = pickupsQuery.data?.pickups ?? [];

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1>Collection Center Manager Dashboard</h1>
          <p className="muted-text">
            Record incoming donations, manage write-offs, and monitor outgoing reserved pickups.
          </p>
        </div>
        <div className="inline-controls">
          <label className="field compact-field">
            <span>Region</span>
            <input value={region} onChange={(e) => setRegion(e.target.value)} />
          </label>
          {managedCenters.length > 0 && (
            <label className="field compact-field">
              <span>Assigned Center</span>
              <select
                value={activeCenterId}
                onChange={(e) => setSelectedCenterId(e.target.value)}
              >
                {managedCenters.map((c) => (
                  <option key={c.centerId} value={c.centerId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {!activeCenter ? (
        <section className="card">
          <p className="muted-text">
            No collection centers are assigned to <strong>{user?.userId}</strong> in region{' '}
            <code>{region}</code>. Ask an Admin to register a center and add your user ID to{' '}
            <code>managerIds</code>.
          </p>
        </section>
      ) : (
        <>
          <InventoryPanel
            centerId={activeCenter.centerId}
            centerName={activeCenter.name}
            canMutate
          />

          <section className="card">
            <div className="card-title-row">
              <Truck size={18} aria-hidden="true" />
              <h2>Outgoing Pickups — {activeCenter.name}</h2>
            </div>

            {outgoingPickups.length === 0 ? (
              <p className="muted-text">No outgoing pickups scheduled from this center yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Pickup ID</th>
                      <th>Item &amp; Qty</th>
                      <th>Target Shelter</th>
                      <th>Volunteer</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outgoingPickups.map((p) => (
                      <tr key={p.pickupId}>
                        <td>
                          <code>{p.pickupId.slice(0, 8)}</code>
                        </td>
                        <td>
                          {p.quantity} {p.itemType}
                        </td>
                        <td>
                          <code>{p.shelterId.slice(0, 8)}</code>
                        </td>
                        <td>{p.volunteerId ?? 'Unassigned'}</td>
                        <td>
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
