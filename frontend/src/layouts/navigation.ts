import {
  Activity,
  ArrowLeftRight,
  Building2,
  ClipboardList,
  Compass,
  LayoutDashboard,
  MapPin,
  Package,
  Truck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '../types/domain';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  section?: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  CENTER_MANAGER: 'Center Manager',
  SHELTER_COORDINATOR: 'Shelter Coordinator',
  VOLUNTEER: 'Volunteer',
};

export const WORKSPACE_NAV_BY_ROLE: Record<UserRole, WorkspaceNavItem[]> = {
  ADMIN: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, section: 'Operations' },
    { id: 'allocations', label: 'Allocations & Pickups', icon: ArrowLeftRight, section: 'Operations' },
    { id: 'network', label: 'Centers & Shelters', icon: Building2, section: 'Network' },
    { id: 'team', label: 'Team', icon: Users, section: 'Organization' },
    { id: 'activity', label: 'Activity & Audit', icon: ClipboardList, section: 'Organization' },
  ],
  CENTER_MANAGER: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, section: 'Center' },
    { id: 'inventory', label: 'Inventory', icon: Package, section: 'Center' },
    { id: 'pickups', label: 'Outgoing Pickups', icon: Truck, section: 'Center' },
  ],
  SHELTER_COORDINATOR: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, section: 'Shelter' },
    { id: 'needs', label: 'Shelter Needs', icon: Compass, section: 'Shelter' },
    { id: 'deliveries', label: 'Incoming Deliveries', icon: Truck, section: 'Shelter' },
  ],
  VOLUNTEER: [
    { id: 'find', label: 'Find Pickups', icon: MapPin, section: 'Dispatch' },
    { id: 'assignments', label: 'My Assignments', icon: Activity, section: 'Dispatch' },
  ],
};

export function getDefaultTabForRole(role: UserRole): string {
  return WORKSPACE_NAV_BY_ROLE[role][0]?.id ?? 'overview';
}
