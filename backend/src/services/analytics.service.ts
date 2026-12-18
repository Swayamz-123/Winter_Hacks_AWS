import { type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { InventoryRepository } from '../repositories/inventory.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { ShelterDemandRepository } from '../repositories/shelterDemand.repository.js';
import { ITEM_TYPES, type ItemType } from '../types/domain.js';

export interface AnalyticsQuery {
  region?: string | undefined;
  itemType?: ItemType | undefined;
  centerId?: string | undefined;
  shelterId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface AnalyticsSummary {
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
}

export interface CenterInventoryBreakdown {
  centerId: string;
  centerName: string;
  totalReceived: number;
  availableQty: number;
  reservedQty: number;
  inTransitQty: number;
  distributedQty: number;
  writtenOffQty: number;
}

export interface ShelterFulfillmentBreakdown {
  shelterId: string;
  shelterName: string;
  priority: number;
  requestedQty: number;
  allocatedQty: number;
  fulfilledQty: number;
  unfulfilledQty: number;
  fulfillmentPct: number;
}

export interface ItemSupplyDemandBreakdown {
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
}

export interface PickupPipelineStats {
  OPEN: number;
  CLAIMED: number;
  COLLECTED: number;
  DELIVERED: number;
  CANCELLED: number;
}

export interface AdminAnalyticsResponse {
  region: string;
  summary: AnalyticsSummary;
  pickupPipeline: PickupPipelineStats;
  itemBreakdown: ItemSupplyDemandBreakdown[];
  centerBreakdown: CenterInventoryBreakdown[];
  shelterBreakdown: ShelterFulfillmentBreakdown[];
}

export class AnalyticsService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly inventoryRepo = new InventoryRepository(client, tables.inventory),
    private readonly demandRepo = new ShelterDemandRepository(client, tables.shelterDemand),
    private readonly pickupRepo = new PickupTaskRepository(client, tables.pickupTasks),
  ) {}

  /**
   * Computes real-time operational analytics using GSI and partition queries (no full-table scans).
   */
  async getAdminAnalytics(query: AnalyticsQuery): Promise<AdminAnalyticsResponse> {
    const region = query.region ?? 'default';

    const [allCenters, allShelters] = await Promise.all([
      this.centerRepo.listByRegion(region),
      this.shelterRepo.listByRegion(region),
    ]);

    const centers = query.centerId
      ? allCenters.filter((c) => c.centerId === query.centerId)
      : allCenters;
    const shelters = query.shelterId
      ? allShelters.filter((s) => s.shelterId === query.shelterId)
      : allShelters;

    const [invLists, demandLists, pickupLists] = await Promise.all([
      Promise.all(centers.map((c) => this.inventoryRepo.listByCenter(c.centerId))),
      Promise.all(shelters.map((s) => this.demandRepo.listByShelter(s.shelterId))),
      query.shelterId
        ? Promise.all(shelters.map((s) => this.pickupRepo.listByShelter(s.shelterId)))
        : Promise.all(centers.map((c) => this.pickupRepo.listByCenter(c.centerId))),
    ]);

    const inventories = invLists
      .flat()
      .filter((inv) => !query.itemType || inv.itemType === query.itemType);

    const demands = demandLists
      .flat()
      .filter((d) => !query.itemType || d.itemType === query.itemType);

    const fromMs = query.from ? Date.parse(query.from) : undefined;
    const toMs = query.to ? Date.parse(query.to) : undefined;

    const seenPickupIds = new Set<string>();
    const pickups = pickupLists.flat().filter((p) => {
      if (seenPickupIds.has(p.pickupId)) return false;
      seenPickupIds.add(p.pickupId);
      if (query.itemType && p.itemType !== query.itemType) return false;
      if (query.centerId && p.centerId !== query.centerId) return false;
      if (query.shelterId && p.shelterId !== query.shelterId) return false;

      const createdMs = Date.parse(p.createdAt);
      if (fromMs !== undefined && Number.isFinite(fromMs) && createdMs < fromMs) return false;
      if (toMs !== undefined && Number.isFinite(toMs) && createdMs > toMs) return false;
      return true;
    });

    const totalReceived = inventories.reduce((s, r) => s + r.totalReceived, 0);
    const availableQty = inventories.reduce((s, r) => s + r.availableQty, 0);
    const reservedQty = inventories.reduce((s, r) => s + r.reservedQty, 0);
    const inTransitQty = inventories.reduce((s, r) => s + r.inTransitQty, 0);
    const distributedQty = inventories.reduce((s, r) => s + r.distributedQty, 0);
    const writtenOffQty = inventories.reduce((s, r) => s + r.writtenOffQty, 0);

    const totalDemandQty = demands.reduce((s, d) => s + d.requestedQty, 0);
    const allocatedDemandQty = demands.reduce((s, d) => s + d.allocatedQty, 0);
    const fulfilledDemandQty = demands.reduce((s, d) => s + d.fulfilledQty, 0);
    const unfulfilledDemandQty = demands.reduce(
      (s, d) => s + Math.max(0, d.requestedQty - d.fulfilledQty),
      0,
    );

    const fulfillmentPct =
      totalDemandQty > 0
        ? Number(Math.min(100, (fulfilledDemandQty / totalDemandQty) * 100).toFixed(1))
        : 0;

    const usableSupply = Math.max(0, totalReceived - writtenOffQty);
    const allocatedOrMoved = reservedQty + inTransitQty + distributedQty;
    const allocationEfficiencyPct =
      usableSupply > 0
        ? Number(Math.min(100, (allocatedOrMoved / usableSupply) * 100).toFixed(1))
        : 0;

    const pickupPipeline: PickupPipelineStats = {
      OPEN: 0,
      CLAIMED: 0,
      COLLECTED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
    };
    let deliveredUnits = 0;
    const deliveryDurationsHours: number[] = [];

    for (const p of pickups) {
      pickupPipeline[p.status] += 1;
      if (p.status === 'DELIVERED') {
        deliveredUnits += p.quantity;
        if (p.deliveredAt) {
          const ms = Date.parse(p.deliveredAt) - Date.parse(p.createdAt);
          if (Number.isFinite(ms) && ms >= 0) {
            deliveryDurationsHours.push(ms / 3_600_000);
          }
        }
      }
    }

    const activePickups =
      pickupPipeline.OPEN + pickupPipeline.CLAIMED + pickupPipeline.COLLECTED;
    const nonCancelledPickups = pickups.length - pickupPipeline.CANCELLED;
    const deliveryCompletionPct =
      nonCancelledPickups > 0
        ? Number(((pickupPipeline.DELIVERED / nonCancelledPickups) * 100).toFixed(1))
        : 0;
    const avgDeliveryHours =
      deliveryDurationsHours.length > 0
        ? Number(
            (
              deliveryDurationsHours.reduce((a, b) => a + b, 0) /
              deliveryDurationsHours.length
            ).toFixed(2),
          )
        : null;

    const itemTypesToShow = query.itemType ? [query.itemType] : [...ITEM_TYPES];
    const itemBreakdown: ItemSupplyDemandBreakdown[] = itemTypesToShow.map((itemType) => {
      const itemInv = inventories.filter((i) => i.itemType === itemType);
      const itemDem = demands.filter((d) => d.itemType === itemType);
      const reqQty = itemDem.reduce((s, d) => s + d.requestedQty, 0);
      const fulQty = itemDem.reduce((s, d) => s + d.fulfilledQty, 0);
      return {
        itemType,
        totalReceived: itemInv.reduce((s, r) => s + r.totalReceived, 0),
        availableQty: itemInv.reduce((s, r) => s + r.availableQty, 0),
        reservedQty: itemInv.reduce((s, r) => s + r.reservedQty, 0),
        inTransitQty: itemInv.reduce((s, r) => s + r.inTransitQty, 0),
        distributedQty: itemInv.reduce((s, r) => s + r.distributedQty, 0),
        writtenOffQty: itemInv.reduce((s, r) => s + r.writtenOffQty, 0),
        requestedQty: reqQty,
        fulfilledQty: fulQty,
        unfulfilledQty: itemDem.reduce(
          (s, d) => s + Math.max(0, d.requestedQty - d.fulfilledQty),
          0,
        ),
      };
    });

    const centerBreakdown: CenterInventoryBreakdown[] = centers.map((c) => {
      const rows = inventories.filter((i) => i.centerId === c.centerId);
      return {
        centerId: c.centerId,
        centerName: c.name,
        totalReceived: rows.reduce((s, r) => s + r.totalReceived, 0),
        availableQty: rows.reduce((s, r) => s + r.availableQty, 0),
        reservedQty: rows.reduce((s, r) => s + r.reservedQty, 0),
        inTransitQty: rows.reduce((s, r) => s + r.inTransitQty, 0),
        distributedQty: rows.reduce((s, r) => s + r.distributedQty, 0),
        writtenOffQty: rows.reduce((s, r) => s + r.writtenOffQty, 0),
      };
    });

    const shelterBreakdown: ShelterFulfillmentBreakdown[] = shelters.map((sh) => {
      const rows = demands.filter((d) => d.shelterId === sh.shelterId);
      const reqQty = rows.reduce((s, r) => s + r.requestedQty, 0);
      const allocQty = rows.reduce((s, r) => s + r.allocatedQty, 0);
      const fulQty = rows.reduce((s, r) => s + r.fulfilledQty, 0);
      const unfulQty = rows.reduce((s, r) => s + Math.max(0, r.requestedQty - r.fulfilledQty), 0);
      return {
        shelterId: sh.shelterId,
        shelterName: sh.name,
        priority: sh.priority,
        requestedQty: reqQty,
        allocatedQty: allocQty,
        fulfilledQty: fulQty,
        unfulfilledQty: unfulQty,
        fulfillmentPct:
          reqQty > 0 ? Number(Math.min(100, (fulQty / reqQty) * 100).toFixed(1)) : 0,
      };
    });

    return {
      region,
      summary: {
        totalReceived,
        availableQty,
        reservedQty,
        inTransitQty,
        distributedQty,
        writtenOffQty,
        totalDemandQty,
        allocatedDemandQty,
        fulfilledDemandQty,
        unfulfilledDemandQty,
        fulfillmentPct,
        allocationEfficiencyPct,
        activePickups,
        completedDeliveries: pickupPipeline.DELIVERED,
        deliveredUnits,
        deliveryCompletionPct,
        avgDeliveryHours,
      },
      pickupPipeline,
      itemBreakdown,
      centerBreakdown,
      shelterBreakdown,
    };
  }
}
