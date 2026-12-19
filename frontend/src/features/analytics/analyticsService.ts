import { apiFetch } from '../../services/apiClient';
import type { ItemType } from '../../types/domain';

export interface AnalyticsFilters {
  region: string;
  itemType?: ItemType | '';
  centerId?: string;
  shelterId?: string;
  from?: string;
  to?: string;
}

export interface AdminAnalyticsResponse {
  region: string;
  summary: {
    totalReceived: number;
    availableQty: number;
    reservedQty: number;
    inTransitQty: number;
    distributedQty: number;
    writtenOffQty: number;
    totalDemandQty: number;
    allocatedDemandQty: number;
    fulfilledDemandQty: number;
    unfulfilledDemandQty: number;
    fulfillmentPct: number;
    allocationEfficiencyPct: number;
    activePickups: number;
    completedDeliveries: number;
    deliveredUnits: number;
    deliveryCompletionPct: number;
    avgDeliveryHours: number | null;
  };
  pickupPipeline: {
    OPEN: number;
    CLAIMED: number;
    COLLECTED: number;
    DELIVERED: number;
    CANCELLED: number;
  };
  itemBreakdown: Array<{
    itemType: ItemType;
    totalReceived: number;
    availableQty: number;
    reservedQty: number;
    inTransitQty: number;
    distributedQty: number;
    writtenOffQty: number;
    requestedQty: number;
    fulfilledQty: number;
    unfulfilledQty: number;
  }>;
  centerBreakdown: Array<{
    centerId: string;
    centerName: string;
    totalReceived: number;
    availableQty: number;
    reservedQty: number;
    inTransitQty: number;
    distributedQty: number;
    writtenOffQty: number;
  }>;
  shelterBreakdown: Array<{
    shelterId: string;
    shelterName: string;
    priority: number;
    requestedQty: number;
    allocatedQty: number;
    fulfilledQty: number;
    unfulfilledQty: number;
    fulfillmentPct: number;
  }>;
}

export function fetchAdminAnalytics(
  filters: AnalyticsFilters,
): Promise<AdminAnalyticsResponse> {
  const params = new URLSearchParams({ region: filters.region.trim() || 'default' });
  if (filters.itemType) params.set('itemType', filters.itemType);
  if (filters.centerId) params.set('centerId', filters.centerId);
  if (filters.shelterId) params.set('shelterId', filters.shelterId);
  if (filters.from) {
    const parsedFrom = new Date(filters.from);
    if (!Number.isNaN(parsedFrom.getTime())) {
      params.set('from', parsedFrom.toISOString());
    }
  }
  if (filters.to) {
    const parsedTo = new Date(`${filters.to}T23:59:59.999Z`);
    if (!Number.isNaN(parsedTo.getTime())) {
      params.set('to', parsedTo.toISOString());
    }
  }

  return apiFetch<AdminAnalyticsResponse>(`/operations/analytics?${params.toString()}`);
}
