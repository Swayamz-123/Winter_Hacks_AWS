import type { DemandStatus, PickupStatus } from '../types/domain';

type BadgeStatus = PickupStatus | DemandStatus | string;

const STATUS_CLASS_MAP: Record<string, string> = {
  OPEN: 'badge-blue',
  CLAIMED: 'badge-amber',
  COLLECTED: 'badge-purple',
  DELIVERED: 'badge-green',
  CANCELLED: 'badge-gray',
  UNMET: 'badge-amber',
  PARTIAL: 'badge-blue',
  FULFILLED: 'badge-green',
  OVER_ALLOCATED: 'badge-red',
};

export function StatusBadge({ status }: { status: BadgeStatus }) {
  const cls = STATUS_CLASS_MAP[status] ?? 'badge-gray';
  return <span className={`status-badge ${cls}`}>{status}</span>;
}
