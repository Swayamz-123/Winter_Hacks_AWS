import { useAuth } from '../features/auth/AuthContext';
import { AdminDashboard } from '../features/dashboard/AdminDashboard';
import { CenterManagerDashboard } from '../features/dashboard/CenterManagerDashboard';
import { ShelterCoordinatorDashboard } from '../features/dashboard/ShelterCoordinatorDashboard';
import { VolunteerDashboard } from '../features/dashboard/VolunteerDashboard';

export function DashboardPage() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  switch (user.role) {
    case 'ADMIN':
      return <AdminDashboard />;
    case 'CENTER_MANAGER':
      return <CenterManagerDashboard />;
    case 'SHELTER_COORDINATOR':
      return <ShelterCoordinatorDashboard />;
    case 'VOLUNTEER':
      return <VolunteerDashboard />;
  }
}
