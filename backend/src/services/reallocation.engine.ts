import type {
  Center,
  ItemType,
  PickupStatus,
  PickupTask,
  Shelter,
  ShelterDemandRecord,
} from '../types/domain.js';
import { calculateHaversineKm } from '../utils/geo.js';

export type ReallocationMode = 'FULL_REASSIGN' | 'SPLIT_OPEN_PICKUP';

export interface ReallocationRecommendation {
  recommendationKey: string;
  pickupId: string;
  pickupStatus: Extract<PickupStatus, 'OPEN' | 'CLAIMED'>;
  mode: ReallocationMode;
  centerId: string;
  centerName: string;
  sourceShelterId: string;
  sourceShelterName: string;
  targetShelterId: string;
  targetShelterName: string;
  targetShelterPriority: number;
  region: string;
  itemType: ItemType;
  suggestedQty: number;
  sourceExcessQty: number;
  targetRemainingDemand: number;
  distanceKm: number;
  impactScore: number;
  feasibility: 'HIGH' | 'MEDIUM';
  reason: string;
}

export interface ReallocationEngineInput {
  centers: Center[];
  shelters: Shelter[];
  demands: ShelterDemandRecord[];
  pickups: PickupTask[];
  itemTypeFilter?: ItemType;
}

/**
 * Pure, deterministic smart inventory reallocation recommendation engine.
 * Never mutates state or touches COLLECTED/DELIVERED pickups; ranks safe redistributions by impact & feasibility.
 */
export function generateReallocationRecommendations(
  input: ReallocationEngineInput,
): ReallocationRecommendation[] {
  const centerById = new Map(
    input.centers.filter((c) => c.isActive).map((c) => [c.centerId, c]),
  );
  const shelterById = new Map(
    input.shelters.filter((s) => s.isActive).map((s) => [s.shelterId, s]),
  );

  // Source excess = committed (allocated + fulfilled) - requestedQty > 0
  const excessByShelterItem = new Map<string, number>();
  // Target unmet remaining demand = requestedQty - (allocated + fulfilled) > 0
  const unmetDemands: Array<{
    demand: ShelterDemandRecord;
    shelter: Shelter;
    remaining: number;
  }> = [];

  for (const d of input.demands) {
    if (input.itemTypeFilter && d.itemType !== input.itemTypeFilter) {
      continue;
    }
    const shelter = shelterById.get(d.shelterId);
    if (!shelter) {
      continue;
    }
    const committed = d.allocatedQty + d.fulfilledQty;
    const excess = committed - d.requestedQty;
    if (excess > 0 && d.allocatedQty > 0) {
      excessByShelterItem.set(`${d.shelterId}#${d.itemType}`, Math.min(excess, d.allocatedQty));
    }
    const remaining = d.requestedQty - committed;
    if (remaining > 0) {
      unmetDemands.push({ demand: d, shelter, remaining });
    }
  }

  if (excessByShelterItem.size === 0 || unmetDemands.length === 0) {
    return [];
  }

  // Only OPEN or CLAIMED pickups are eligible; COLLECTED, DELIVERED, and CANCELLED are strictly excluded.
  const eligiblePickups = input.pickups.filter(
    (p): p is PickupTask & { status: 'OPEN' | 'CLAIMED' } => {
      if (p.status !== 'OPEN' && p.status !== 'CLAIMED') {
        return false;
      }
      if (input.itemTypeFilter && p.itemType !== input.itemTypeFilter) {
        return false;
      }
      const key = `${p.shelterId}#${p.itemType}`;
      return (excessByShelterItem.get(key) ?? 0) > 0;
    },
  );

  const recommendations: ReallocationRecommendation[] = [];

  for (const pickup of eligiblePickups) {
    const sourceKey = `${pickup.shelterId}#${pickup.itemType}`;
    const sourceExcessQty = excessByShelterItem.get(sourceKey) ?? 0;
    if (sourceExcessQty <= 0) {
      continue;
    }

    const sourceShelter = shelterById.get(pickup.shelterId);
    const center = centerById.get(pickup.centerId);
    if (!sourceShelter || !center) {
      continue;
    }

    const matchingTargets = unmetDemands.filter(
      (t) =>
        t.demand.itemType === pickup.itemType &&
        t.shelter.shelterId !== pickup.shelterId &&
        t.remaining > 0,
    );

    for (const target of matchingTargets) {
      // CLAIMED pickups cannot be split mid-assignment; only full reassignment is safe.
      if (pickup.status === 'CLAIMED' && pickup.quantity > Math.min(sourceExcessQty, target.remaining)) {
        continue;
      }

      const maxTransferable = Math.min(pickup.quantity, sourceExcessQty, target.remaining);
      if (maxTransferable <= 0) {
        continue;
      }

      const mode: ReallocationMode =
        maxTransferable === pickup.quantity ? 'FULL_REASSIGN' : 'SPLIT_OPEN_PICKUP';

      const distanceKm = calculateHaversineKm(
        center.latitude,
        center.longitude,
        target.shelter.latitude,
        target.shelter.longitude,
      );

      const urgencyScore = Math.max(0, 6 - target.shelter.priority) * 16; // max 80 -> scaled below
      const fulfillmentRatio = maxTransferable / target.remaining;
      const reliefRatio = maxTransferable / sourceExcessQty;
      const proximityScore = Math.max(0, 20 - Math.min(20, distanceKm * 0.8));
      const readinessScore = pickup.status === 'OPEN' ? 12 : 4;

      const impactScore = Number(
        Math.min(
          100,
          urgencyScore * 0.45 +
            fulfillmentRatio * 30 +
            reliefRatio * 20 +
            proximityScore * 0.7 +
            readinessScore,
        ).toFixed(1),
      );

      const feasibility: 'HIGH' | 'MEDIUM' = pickup.status === 'OPEN' ? 'HIGH' : 'MEDIUM';

      const statusNote =
        pickup.status === 'OPEN'
          ? mode === 'FULL_REASSIGN'
            ? 'Unclaimed OPEN bundle ready for instant reassignment'
            : `Unclaimed OPEN bundle (${pickup.quantity} units) can safely split ${maxTransferable} units`
          : 'Claimed (not yet collected) bundle; requires volunteer route update';

      recommendations.push({
        recommendationKey: `${pickup.pickupId}->${target.shelter.shelterId}`,
        pickupId: pickup.pickupId,
        pickupStatus: pickup.status,
        mode,
        centerId: center.centerId,
        centerName: center.name,
        sourceShelterId: sourceShelter.shelterId,
        sourceShelterName: sourceShelter.name,
        targetShelterId: target.shelter.shelterId,
        targetShelterName: target.shelter.name,
        targetShelterPriority: target.shelter.priority,
        region: target.shelter.region,
        itemType: pickup.itemType,
        suggestedQty: maxTransferable,
        sourceExcessQty,
        targetRemainingDemand: target.remaining,
        distanceKm,
        impactScore,
        feasibility,
        reason: `${sourceShelter.name} has ${sourceExcessQty} excess allocated ${pickup.itemType}; ${target.shelter.name} (Priority ${target.shelter.priority}) needs ${target.remaining} (${distanceKm} km from ${center.name}). ${statusNote}.`,
      });
    }
  }

  return recommendations.sort((a, b) => {
    if (b.impactScore !== a.impactScore) {
      return b.impactScore - a.impactScore;
    }
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return a.recommendationKey.localeCompare(b.recommendationKey);
  });
}
