import { pathToFileURL } from 'node:url';
import { dynamoDbClient, TABLE_NAMES } from '../config/dynamodb.js';
import { env } from '../config/env.js';
import { ensureLocalTables } from './tables.js';
import { AllocationService } from '../services/allocation.service.js';
import { CenterService } from '../services/center.service.js';
import { DemandService } from '../services/demand.service.js';
import { InventoryService } from '../services/inventory.service.js';
import { PickupService } from '../services/pickup.service.js';
import { ShelterService } from '../services/shelter.service.js';
import type { AuthenticatedUser } from '../types/auth.js';

/**
 * Deterministic standalone demo data seeder for local DynamoDB hackathon demonstrations.
 * Run explicitly via `npm run seed:demo`. Never imported into production request paths.
 */
export async function seedDemoData(): Promise<void> {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo data in NODE_ENV=production');
  }

  if (env.DYNAMODB_ENDPOINT) {
    await ensureLocalTables(dynamoDbClient, TABLE_NAMES);
  }

  const admin: AuthenticatedUser = { userId: 'admin-1', role: 'ADMIN' };
  const mgr1: AuthenticatedUser = { userId: 'mgr-1', role: 'CENTER_MANAGER' };
  const coord1: AuthenticatedUser = { userId: 'coord-1', role: 'SHELTER_COORDINATOR' };
  const vol1: AuthenticatedUser = { userId: 'vol-1', role: 'VOLUNTEER' };

  const centerService = new CenterService();
  const shelterService = new ShelterService();
  const inventoryService = new InventoryService();
  const demandService = new DemandService();
  const allocationService = new AllocationService();
  const pickupService = new PickupService();

  const existingCenters = await centerService.listCenters('default');
  if (existingCenters.length > 0) {
    console.log('[seed] Region "default" already has centers; skipping duplicate seed.');
    return;
  }

  const hubCentral = await centerService.createCenter(
    {
      name: 'Central Relief Hub',
      address: '10 Connaught Relief Rd, New Delhi',
      region: 'default',
      latitude: 28.6139,
      longitude: 77.209,
      managerIds: ['mgr-1'],
    },
    admin,
  );

  const hubEast = await centerService.createCenter(
    {
      name: 'East Community Depot',
      address: '42 Yamuna Depot Marg, New Delhi',
      region: 'default',
      latitude: 28.635,
      longitude: 77.275,
      managerIds: ['mgr-1'],
    },
    admin,
  );

  const shelterNorth = await shelterService.createShelter(
    {
      name: 'North Night Shelter (Urgent)',
      address: '22 Kashmere Gate Lane',
      region: 'default',
      latitude: 28.667,
      longitude: 77.228,
      priority: 1,
      coordinatorIds: ['coord-1'],
    },
    admin,
  );

  const shelterSouth = await shelterService.createShelter(
    {
      name: 'South Winter Refuge',
      address: '18 Saket Relief Ave',
      region: 'default',
      latitude: 28.524,
      longitude: 77.206,
      priority: 2,
      coordinatorIds: ['coord-1'],
    },
    admin,
  );

  // Receive donations
  await inventoryService.receiveDonation(
    hubCentral.centerId,
    { itemType: 'BLANKETS', quantity: 120, note: 'Initial winter drive batch' },
    mgr1,
  );
  await inventoryService.receiveDonation(
    hubCentral.centerId,
    { itemType: 'JACKETS', quantity: 60, note: 'Corporate warm coat batch' },
    mgr1,
  );
  await inventoryService.receiveDonation(
    hubEast.centerId,
    { itemType: 'SWEATERS', quantity: 80, note: 'Community knitwear drive' },
    mgr1,
  );

  // Register shelter demands
  await demandService.upsertDemand(shelterNorth.shelterId, 'BLANKETS', 80, coord1);
  await demandService.upsertDemand(shelterNorth.shelterId, 'JACKETS', 35, coord1);
  await demandService.upsertDemand(shelterSouth.shelterId, 'BLANKETS', 50, coord1);
  await demandService.upsertDemand(shelterSouth.shelterId, 'SWEATERS', 40, coord1);

  // Confirm 1 delivered pickup + 1 OPEN pickup + create an over-allocated scenario on South Shelter?
  // Let's keep North Shelter with 1 delivered (30 blankets) and 1 OPEN (20 jackets), plus South Shelter unmet!
  const deliveredAlloc = await allocationService.confirmAllocation(
    {
      centerId: hubCentral.centerId,
      shelterId: shelterNorth.shelterId,
      itemType: 'BLANKETS',
      quantity: 30,
    },
    admin,
  );
  await pickupService.claimPickup(deliveredAlloc.body.pickup.pickupId, vol1);
  await pickupService.collectPickup(deliveredAlloc.body.pickup.pickupId, vol1);
  await pickupService.deliverPickup(deliveredAlloc.body.pickup.pickupId, vol1);

  // Leave an OPEN pickup for volunteers to claim live during demo
  await allocationService.confirmAllocation(
    {
      centerId: hubEast.centerId,
      shelterId: shelterSouth.shelterId,
      itemType: 'SWEATERS',
      quantity: 25,
    },
    admin,
  );

  console.log('[seed] Demo data ready for region "default":');
  console.log(`  - Centers: ${hubCentral.name}, ${hubEast.name}`);
  console.log(`  - Shelters: ${shelterNorth.name}, ${shelterSouth.name}`);
  console.log('  - Sign in via /login using quick accounts: admin-1, mgr-1, coord-1, vol-1');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDemoData()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Demo seed failed:', err);
      process.exit(1);
    });
}
