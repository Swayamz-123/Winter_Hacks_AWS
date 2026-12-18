import { MyAssignmentsPanel } from '../pickups/MyAssignmentsPanel';
import { OpenPickupsPanel } from '../pickups/OpenPickupsPanel';

export function VolunteerDashboard() {
  return (
    <div className="stack-lg">
      <div>
        <h1>Volunteer Pickup Dispatch</h1>
        <p className="muted-text">
          Explore open relief routes on the map, claim a bundle, and confirm pickup &amp; delivery.
        </p>
      </div>

      <OpenPickupsPanel canClaim />
      <MyAssignmentsPanel />
    </div>
  );
}
