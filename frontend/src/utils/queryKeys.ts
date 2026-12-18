export const queryKeys = {
  health: ['health'] as const,
  dbHealth: ['health', 'db'] as const,
  me: ['auth', 'me'] as const,
  cognitoUsers: ['auth', 'users'] as const,
  centers: (region = 'default') => ['centers', region] as const,
  centerDetail: (centerId: string) => ['centers', 'detail', centerId] as const,
  centerInventory: (centerId: string) => ['inventory', centerId] as const,
  centerPickups: (centerId: string) => ['pickups', 'center', centerId] as const,
  shelters: (region = 'default') => ['shelters', region] as const,
  shelterDetail: (shelterId: string) => ['shelters', 'detail', shelterId] as const,
  shelterDemands: (shelterId: string) => ['demands', shelterId] as const,
  shelterOverAllocations: (shelterId: string) => ['over-allocations', shelterId] as const,
  allOverAllocations: (region = 'default') => ['over-allocations', 'all', region] as const,
  allocationSuggestions: (region = 'default', itemType?: string) =>
    ['allocations', 'suggestions', region, itemType ?? 'ALL'] as const,
  reallocationRecommendations: (region = 'default', itemType?: string) =>
    ['allocations', 'reallocation-recommendations', region, itemType ?? 'ALL'] as const,
  openPickups: (filters: Record<string, unknown>) => ['pickups', 'open', filters] as const,
  myAssignments: ['pickups', 'my-assignments'] as const,
  audits: ['operations', 'audits'] as const,
  notifications: ['operations', 'notifications'] as const,
  analytics: (filters: Record<string, unknown>) => ['operations', 'analytics', filters] as const,
};
