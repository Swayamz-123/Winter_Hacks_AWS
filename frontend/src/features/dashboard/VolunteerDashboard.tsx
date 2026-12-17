import { MyAssignmentsPanel } from '../pickups/MyAssignmentsPanel';
import { OpenPickupsPanel } from '../pickups/OpenPickupsPanel';

export function VolunteerDashboard() {
  return (
    <div className="stack-lg">
      <div>
        <h1>Volunteer Pickup Coordination</h1>
        <p className="muted-text">
          Filter nearby OPEN bundles, claim atomically (protected by DynamoDB transactions), and
          confirm collection and delivery.
        </p>
      </div>

      <OpenPickupsPanel canClaim />
      <MyAssignmentsPanel />
    </div>
  );
}
