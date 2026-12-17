import { describe, expect, it } from 'vitest';
import { generateAllocationSuggestions } from '../src/services/allocation.engine.js';
import { assertInventoryInvariant } from '../src/services/inventory.service.js';
import type {
  Center,
  InventoryRecord,
  Shelter,
  ShelterDemandRecord,
} from '../src/types/domain.js';
import { calculateHaversineKm } from '../src/utils/geo.js';

const now = '2026-12-17T00:00:00.000Z';

function makeCenter(id: string, lat: number, lng: number, isActive = true): Center {
  return {
    centerId: id,
    name: `Center ${id}`,
    address: `Addr ${id}`,
    region: 'default',
    latitude: lat,
    longitude: lng,
    managerIds: [],
    isActive,
    createdAt: now,
    updatedAt: now,
  };
}

function makeShelter(id: string, lat: number, lng: number, priority: number): Shelter {
  return {
    shelterId: id,
    name: `Shelter ${id}`,
    address: `Addr ${id}`,
    region: 'default',
    latitude: lat,
    longitude: lng,
    priority,
    coordinatorIds: [],
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
}

function makeInventory(centerId: string, availableQty: number): InventoryRecord {
  return {
    centerId,
    itemType: 'BLANKETS',
    totalReceived: availableQty,
    availableQty,
    reservedQty: 0,
    inTransitQty: 0,
    distributedQty: 0,
    writtenOffQty: 0,
    version: 1,
    updatedAt: now,
  };
}

function makeDemand(shelterId: string, requestedQty: number): ShelterDemandRecord {
  return {
    shelterId,
    itemType: 'BLANKETS',
    requestedQty,
    allocatedQty: 0,
    fulfilledQty: 0,
    priority: 1,
    status: 'UNMET',
    updatedAt: now,
  };
}

describe('Haversine & Allocation Engine', () => {
  it('calculates accurate Haversine distances', () => {
    const zero = calculateHaversineKm(28.6139, 77.209, 28.6139, 77.209);
    expect(zero).toBe(0);

    // Connaught Place to India Gate (~2-4 km)
    const shortDist = calculateHaversineKm(28.6315, 77.2167, 28.6129, 77.2295);
    expect(shortDist).toBeGreaterThan(2);
    expect(shortDist).toBeLessThan(3.5);
  });

  it('prioritizes higher-urgency shelters and nearest centers without double-counting stock', () => {
    const centers = [
      makeCenter('near', 28.62, 77.22),
      makeCenter('far', 28.75, 77.35),
    ];
    const shelters = [
      makeShelter('low-prio', 28.621, 77.221, 4),
      makeShelter('high-prio', 28.622, 77.222, 1),
    ];
    const inventory = [makeInventory('near', 30), makeInventory('far', 50)];
    const demands = [makeDemand('low-prio', 25), makeDemand('high-prio', 40)];

    const suggestions = generateAllocationSuggestions({
      centers,
      shelters,
      inventory,
      demands,
    });

    // High-priority shelter gets all 30 from 'near' first, then 10 from 'far'.
    expect(suggestions[0]).toMatchObject({
      shelterId: 'high-prio',
      centerId: 'near',
      suggestedQty: 30,
    });
    expect(suggestions[1]).toMatchObject({
      shelterId: 'high-prio',
      centerId: 'far',
      suggestedQty: 10,
    });
    // Low-priority shelter gets remaining 25 from 'far'.
    expect(suggestions[2]).toMatchObject({
      shelterId: 'low-prio',
      centerId: 'far',
      suggestedQty: 25,
    });
  });

  it('enforces the inventory accounting invariant', () => {
    expect(() =>
      assertInventoryInvariant({
        centerId: 'c1',
        itemType: 'BLANKETS',
        totalReceived: 100,
        availableQty: 40,
        reservedQty: 20,
        inTransitQty: 15,
        distributedQty: 20,
        writtenOffQty: 5,
        version: 3,
        updatedAt: now,
      }),
    ).not.toThrow();

    expect(() =>
      assertInventoryInvariant({
        centerId: 'c1',
        itemType: 'BLANKETS',
        totalReceived: 100,
        availableQty: 50,
        reservedQty: 20,
        inTransitQty: 15,
        distributedQty: 20,
        writtenOffQty: 5,
        version: 3,
        updatedAt: now,
      }),
    ).toThrow(/Inventory invariant violated/);
  });
});
