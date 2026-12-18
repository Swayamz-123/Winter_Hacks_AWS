import type { PickupTask } from '../../types/domain';

interface PickupMapProps {
  pickups: PickupTask[];
  volunteerCoords?: { lat: number; lng: number } | null;
  selectedPickupId: string | null;
  onSelectPickup: (pickupId: string) => void;
}

interface GeoPoint {
  id: string;
  label: string;
  lat: number;
  lng: number;
  kind: 'center' | 'shelter' | 'volunteer';
  priority?: number;
}

/**
 * Interactive SVG coordinate map plotting centers, shelters, optional volunteer position, and OPEN pickup routes.
 */
export function PickupMap({
  pickups,
  volunteerCoords,
  selectedPickupId,
  onSelectPickup,
}: PickupMapProps) {
  const points: GeoPoint[] = [];
  const centerSeen = new Set<string>();
  const shelterSeen = new Set<string>();

  for (const p of pickups) {
    if (p.center && !centerSeen.has(p.center.centerId)) {
      centerSeen.add(p.center.centerId);
      points.push({
        id: p.center.centerId,
        label: p.center.name,
        lat: p.center.latitude,
        lng: p.center.longitude,
        kind: 'center',
      });
    }
    if (p.shelter && !shelterSeen.has(p.shelter.shelterId)) {
      shelterSeen.add(p.shelter.shelterId);
      points.push({
        id: p.shelter.shelterId,
        label: `${p.shelter.name} (P${p.shelter.priority})`,
        lat: p.shelter.latitude,
        lng: p.shelter.longitude,
        kind: 'shelter',
        priority: p.shelter.priority,
      });
    }
  }

  if (volunteerCoords) {
    points.push({
      id: 'volunteer-me',
      label: 'Your Approx Location',
      lat: volunteerCoords.lat,
      lng: volunteerCoords.lng,
      kind: 'volunteer',
    });
  }

  if (points.length === 0) {
    return null;
  }

  const width = 680;
  const height = 260;
  const pad = 42;

  const lats = points.map((pt) => pt.lat);
  const lngs = points.map((pt) => pt.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const latSpan = Math.max(0.02, maxLat - minLat);
  const lngSpan = Math.max(0.02, maxLng - minLng);

  function project(lat: number, lng: number) {
    const x = pad + ((lng - minLng) / lngSpan) * (width - pad * 2);
    const y = height - pad - ((lat - minLat) / latSpan) * (height - pad * 2);
    return { x, y };
  }

  const selected = pickups.find((p) => p.pickupId === selectedPickupId) ?? pickups[0];

  return (
    <div className="map-panel">
      <div className="map-legend">
        <span className="legend-item">
          <span className="legend-dot dot-center" /> Collection Center
        </span>
        <span className="legend-item">
          <span className="legend-dot dot-shelter" /> Shelter (P1-P5)
        </span>
        {volunteerCoords && (
          <span className="legend-item">
            <span className="legend-dot dot-volunteer" /> Your Location
          </span>
        )}
        <span className="muted-text">Click a route line to highlight pickup</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="pickup-svg-map"
        role="img"
        aria-label="Map of collection centers, shelters, and open pickup routes"
      >
        <rect x={0} y={0} width={width} height={height} fill="#f8fafc" rx={10} />
        {[0.25, 0.5, 0.75].map((ratio) => (
          <g key={ratio}>
            <line
              x1={0}
              y1={height * ratio}
              x2={width}
              y2={height * ratio}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
            <line
              x1={width * ratio}
              y1={0}
              x2={width * ratio}
              y2={height}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
          </g>
        ))}

        {/* Pickup route lines */}
        {pickups.map((p) => {
          if (!p.center || !p.shelter) return null;
          const from = project(p.center.latitude, p.center.longitude);
          const to = project(p.shelter.latitude, p.shelter.longitude);
          const isSelected = p.pickupId === (selected?.pickupId ?? null);
          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          return (
            <g
              key={p.pickupId}
              className="map-route-group"
              onClick={() => onSelectPickup(p.pickupId)}
              style={{ cursor: 'pointer' }}
            >
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={isSelected ? '#1d4ed8' : '#94a3b8'}
                strokeWidth={isSelected ? 3.2 : 1.8}
                strokeDasharray={isSelected ? undefined : '5 4'}
              />
              <rect
                x={midX - 24}
                y={midY - 10}
                width={48}
                height={18}
                rx={9}
                fill={isSelected ? '#1d4ed8' : '#ffffff'}
                stroke={isSelected ? '#1d4ed8' : '#cbd5e1'}
              />
              <text
                x={midX}
                y={midY + 3}
                textAnchor="middle"
                fontSize={10}
                fontWeight={600}
                fill={isSelected ? '#ffffff' : '#0f172a'}
              >
                {p.quantity}
              </text>
            </g>
          );
        })}

        {/* Points */}
        {points.map((pt) => {
          const pos = project(pt.lat, pt.lng);
          const fill =
            pt.kind === 'center'
              ? '#2563eb'
              : pt.kind === 'volunteer'
                ? '#16a34a'
                : pt.priority === 1
                  ? '#dc2626'
                  : '#d97706';
          return (
            <g key={pt.id}>
              <circle cx={pos.x} cy={pos.y} r={pt.kind === 'volunteer' ? 8 : 7} fill={fill} stroke="#ffffff" strokeWidth={2} />
              <text
                x={pos.x}
                y={pos.y - 11}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={600}
                fill="#0f172a"
              >
                {pt.label.length > 22 ? `${pt.label.slice(0, 20)}…` : pt.label}
              </text>
            </g>
          );
        })}
      </svg>

      {selected && (
        <div className="map-selection-bar">
          <span>
            <strong>Selected Route:</strong> {selected.center?.name ?? selected.centerId.slice(0, 8)}{' '}
            → {selected.shelter?.name ?? selected.shelterId.slice(0, 8)} ({selected.quantity}{' '}
            {selected.itemType}, {selected.distanceKm} km route
            {selected.volunteerDistanceKm !== undefined
              ? `, ${selected.volunteerDistanceKm} km from you`
              : ''}
            )
          </span>
          {selected.center && selected.shelter && (
            <a
              className="nav-link"
              href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${selected.center.latitude}%2C${selected.center.longitude}%3B${selected.shelter.latitude}%2C${selected.shelter.longitude}`}
              target="_blank"
              rel="noreferrer"
            >
              External Route Directions ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}
