import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { queryKeys } from '../../utils/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { DemandManagerPanel } from '../shelters/DemandManagerPanel';
import { listShelters } from '../shelters/shelterService';

export function ShelterCoordinatorDashboard() {
  const { user } = useAuth();
  const [region, setRegion] = useState('default');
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

  const activeShelterId = selectedShelterId || assignedShelters[0]?.shelterId || '';
  const activeShelter = assignedShelters.find((s) => s.shelterId === activeShelterId);

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1>Shelter Coordinator Dashboard</h1>
          <p className="muted-text">
            Manage item requirements, track remaining demand, and review incoming deliveries.
          </p>
        </div>
        <div className="inline-controls">
          <label className="field compact-field">
            <span>Region</span>
            <input value={region} onChange={(e) => setRegion(e.target.value)} />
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

      {!activeShelter ? (
        <section className="card">
          <p className="muted-text">
            No shelters are assigned to <strong>{user?.userId}</strong> in region{' '}
            <code>{region}</code>. Ask an Admin to register a shelter and add your user ID to{' '}
            <code>coordinatorIds</code>.
          </p>
        </section>
      ) : (
        <DemandManagerPanel
          shelterId={activeShelter.shelterId}
          shelterName={activeShelter.name}
          canMutate
        />
      )}
    </div>
  );
}
