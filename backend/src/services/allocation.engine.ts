import type {
  Center,
  InventoryRecord,
  ItemType,
  Shelter,
  ShelterDemandRecord,
} from '../types/domain.js';
import { calculateHaversineKm } from '../utils/geo.js';

export interface AllocationSuggestion {
  centerId: string;
  centerName: string;
  shelterId: string;
  shelterName: string;
  shelterPriority: number;
  region: string;
  itemType: ItemType;
  suggestedQty: number;
  distanceKm: number;
  remainingDemandBefore: number;
  remainingDemandAfter: number;
  reason: string;
}

export interface AllocationEngineInput {
  centers: Center[];
  shelters: Shelter[];
  inventory: InventoryRecord[];
  demands: ShelterDemandRecord[];
  itemTypeFilter?: ItemType;
}

/**
 * Pure, deterministic Haversine supply-demand allocation engine.
 * Never reserves or mutates inventory; produces explainable suggestions only.
 */
export function generateAllocationSuggestions(
  input: AllocationEngineInput,
): AllocationSuggestion[] {
  const centerById = new Map(
    input.centers.filter((c) => c.isActive).map((c) => [c.centerId, c]),
  );
  const shelterById = new Map(
    input.shelters.filter((s) => s.isActive).map((s) => [s.shelterId, s]),
  );

  // Track virtual available stock so suggestions across multiple shelters never double-count inventory.
  const virtualAvailable = new Map<string, number>();
  for (const inv of input.inventory) {
    if (inv.availableQty > 0 && centerById.has(inv.centerId)) {
      virtualAvailable.set(`${inv.centerId}#${inv.itemType}`, inv.availableQty);
    }
  }

  const candidateDemands = input.demands
    .filter((d) => {
      if (input.itemTypeFilter && d.itemType !== input.itemTypeFilter) {
        return false;
      }
      if (!shelterById.has(d.shelterId)) {
        return false;
      }
      const remaining = d.requestedQty - (d.allocatedQty + d.fulfilledQty);
      return remaining > 0;
    })
    .map((d) => ({
      demand: d,
      shelter: shelterById.get(d.shelterId)!,
      remaining: d.requestedQty - (d.allocatedQty + d.fulfilledQty),
    }))
    .sort((a, b) => {
      if (a.shelter.priority !== b.shelter.priority) {
        return a.shelter.priority - b.shelter.priority;
      }
      if (b.remaining !== a.remaining) {
        return b.remaining - a.remaining;
      }
      const shelterCmp = a.demand.shelterId.localeCompare(b.demand.shelterId);
      return shelterCmp !== 0 ? shelterCmp : a.demand.itemType.localeCompare(b.demand.itemType);
    });

  const suggestions: AllocationSuggestion[] = [];

  for (const item of candidateDemands) {
    let remaining = item.remaining;

    const rankedCenters = [...centerById.values()]
      .filter((center) => (virtualAvailable.get(`${center.centerId}#${item.demand.itemType}`) ?? 0) > 0)
      .map((center) => ({
        center,
        distanceKm: calculateHaversineKm(
          center.latitude,
          center.longitude,
          item.shelter.latitude,
          item.shelter.longitude,
        ),
        available: virtualAvailable.get(`${center.centerId}#${item.demand.itemType}`) ?? 0,
      }))
      .sort((a, b) => {
        if (a.distanceKm !== b.distanceKm) {
          return a.distanceKm - b.distanceKm;
        }
        if (b.available !== a.available) {
          return b.available - a.available;
        }
        return a.center.centerId.localeCompare(b.center.centerId);
      });

    for (const candidate of rankedCenters) {
      if (remaining <= 0) {
        break;
      }

      const key = `${candidate.center.centerId}#${item.demand.itemType}`;
      const currentAvail = virtualAvailable.get(key) ?? 0;
      if (currentAvail <= 0) {
        continue;
      }

      const suggestedQty = Math.min(remaining, currentAvail);
      const remainingBefore = remaining;
      remaining -= suggestedQty;
      virtualAvailable.set(key, currentAvail - suggestedQty);

      suggestions.push({
        centerId: candidate.center.centerId,
        centerName: candidate.center.name,
        shelterId: item.shelter.shelterId,
        shelterName: item.shelter.name,
        shelterPriority: item.shelter.priority,
        region: item.shelter.region,
        itemType: item.demand.itemType,
        suggestedQty,
        distanceKm: candidate.distanceKm,
        remainingDemandBefore: remainingBefore,
        remainingDemandAfter: remaining,
        reason: `Priority ${item.shelter.priority} shelter matched with nearest center (${candidate.distanceKm} km) holding ${currentAvail} available ${item.demand.itemType}`,
      });
    }
  }

  return suggestions;
}
