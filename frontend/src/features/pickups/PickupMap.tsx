import L from 'leaflet';
import { ExternalLink, Hand } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { PickupTask } from '../../types/domain';

interface PickupMapProps {
  pickups: PickupTask[];
  volunteerCoords?: { lat: number; lng: number } | null;
  selectedPickupId: string | null;
  onSelectPickup: (pickupId: string) => void;
  onVolunteerLocationChange?: (lat: number, lng: number) => void;
  onClaimPickup?: (pickupId: string) => void;
  isClaiming?: boolean;
}

function makeCircleIcon(color: string, label: string, size = 26): L.DivIcon {
  const safeLabel = label.replace(/[<>&"']/g, '');
  return L.divIcon({
    className: 'custom-route-marker',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(35,47,62,0.35);">${safeLabel}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function makeVolunteerPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'custom-volunteer-pin',
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:#15803D;border:3px solid #ffffff;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(21,128,61,0.45);"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });
}

/** Builds XSS-safe popup DOM elements using textContent (never template-string HTML). */
function buildPopupElement(title: string, subtitle: string, meta?: string): HTMLElement {
  const wrap = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = title;
  wrap.appendChild(strong);

  if (meta) {
    const span = document.createElement('span');
    span.textContent = ` ${meta}`;
    wrap.appendChild(span);
  }

  wrap.appendChild(document.createElement('br'));
  const addr = document.createElement('span');
  addr.textContent = subtitle;
  wrap.appendChild(addr);
  return wrap;
}

/**
 * Interactive Leaflet map plotting collection centers, shelters, offset route curves, and draggable volunteer pin.
 */
export function PickupMap({
  pickups,
  volunteerCoords,
  selectedPickupId,
  onSelectPickup,
  onVolunteerLocationChange,
  onClaimPickup,
  isClaiming = false,
}: PickupMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const volMarkerRef = useRef<L.Marker | null>(null);
  const lastBoundsKeyRef = useRef<string>('');

  const onSelectRef = useRef(onSelectPickup);
  const onVolChangeRef = useRef(onVolunteerLocationChange);

  useEffect(() => {
    onSelectRef.current = onSelectPickup;
  }, [onSelectPickup]);

  useEffect(() => {
    onVolChangeRef.current = onVolunteerLocationChange;
  }, [onVolunteerLocationChange]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.6139, 77.209],
      zoom: 11,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onVolChangeRef.current) {
        onVolChangeRef.current(
          Number(e.latlng.lat.toFixed(4)),
          Number(e.latlng.lng.toFixed(4)),
        );
      }
    });

    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      volMarkerRef.current = null;
      lastBoundsKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];
    const seenCenters = new Set<string>();
    const seenShelters = new Set<string>();
    const activeId = selectedPickupId ?? pickups[0]?.pickupId ?? null;

    // Group parallel routes between the same center & shelter so overlapping lines offset cleanly
    const pairCounts = new Map<string, number>();
    const pairIndices = new Map<string, number>();
    for (const p of pickups) {
      if (!p.center || !p.shelter) continue;
      const pairKey = `${p.center.centerId}:${p.shelter.shelterId}`;
      pairCounts.set(pairKey, (pairCounts.get(pairKey) ?? 0) + 1);
    }

    for (const p of pickups) {
      if (!p.center || !p.shelter) continue;
      const isSelected = p.pickupId === activeId;
      const pairKey = `${p.center.centerId}:${p.shelter.shelterId}`;
      const total = pairCounts.get(pairKey) ?? 1;
      const idx = pairIndices.get(pairKey) ?? 0;
      pairIndices.set(pairKey, idx + 1);

      const lat1 = p.center.latitude;
      const lng1 = p.center.longitude;
      const lat2 = p.shelter.latitude;
      const lng2 = p.shelter.longitude;

      let path: L.LatLngExpression[] = [
        [lat1, lng1],
        [lat2, lng2],
      ];

      if (total > 1) {
        const offsetFactor = (idx - (total - 1) / 2) * 0.0045;
        const dLat = lat2 - lat1;
        const dLng = lng2 - lng1;
        const len = Math.hypot(dLat, dLng) || 1;
        const midLat = (lat1 + lat2) / 2 + (-dLng / len) * offsetFactor;
        const midLng = (lng1 + lng2) / 2 + (dLat / len) * offsetFactor;
        path = [
          [lat1, lng1],
          [midLat, midLng],
          [lat2, lng2],
        ];
      }

      const line = L.polyline(path, {
        color: isSelected ? '#FF9900' : '#0F766E',
        weight: isSelected ? 4.5 : 2.75,
        opacity: isSelected ? 0.96 : 0.68,
        dashArray: isSelected ? undefined : '7 6',
      });
      line.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        onSelectRef.current(p.pickupId);
      });
      line.bindTooltip(`${p.quantity} ${p.itemType} (${p.distanceKm} km)`, { sticky: true });
      line.addTo(group);
    }

    for (const p of pickups) {
      if (p.center && !seenCenters.has(p.center.centerId)) {
        seenCenters.add(p.center.centerId);
        const pos: L.LatLngExpression = [p.center.latitude, p.center.longitude];
        boundsPoints.push(pos);
        const m = L.marker(pos, { icon: makeCircleIcon('#232F3E', 'H', 26) });
        m.bindPopup(buildPopupElement(p.center.name, p.center.address, '· Hub'));
        m.on('click', () => onSelectRef.current(p.pickupId));
        m.addTo(group);
      }

      if (p.shelter && !seenShelters.has(p.shelter.shelterId)) {
        seenShelters.add(p.shelter.shelterId);
        const pos: L.LatLngExpression = [p.shelter.latitude, p.shelter.longitude];
        boundsPoints.push(pos);
        const color = p.shelter.priority === 1 ? '#DC2626' : '#FF9900';
        const m = L.marker(pos, { icon: makeCircleIcon(color, `P${p.shelter.priority}`, 26) });
        m.bindPopup(
          buildPopupElement(
            p.shelter.name,
            p.shelter.address,
            `(Priority ${p.shelter.priority})`,
          ),
        );
        m.on('click', () => onSelectRef.current(p.pickupId));
        m.addTo(group);
      }
    }

    if (volMarkerRef.current) {
      volMarkerRef.current.remove();
      volMarkerRef.current = null;
    }

    if (volunteerCoords) {
      const pos: L.LatLngExpression = [volunteerCoords.lat, volunteerCoords.lng];
      boundsPoints.push(pos);
      const vm = L.marker(pos, {
        draggable: Boolean(onVolChangeRef.current),
        icon: makeVolunteerPinIcon(),
      });
      vm.bindTooltip('Your location (drag to adjust)', { direction: 'top' });
      vm.on('dragend', () => {
        const next = vm.getLatLng();
        onVolChangeRef.current?.(Number(next.lat.toFixed(4)), Number(next.lng.toFixed(4)));
      });
      vm.addTo(group);
      volMarkerRef.current = vm;
    }

    const boundsKey = pickups.map((p) => p.pickupId).sort().join(',');
    if (boundsPoints.length > 0 && boundsKey !== lastBoundsKeyRef.current) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 13 });
      lastBoundsKeyRef.current = boundsKey;
    }
  }, [pickups, volunteerCoords, selectedPickupId]);

  const selected = pickups.find((p) => p.pickupId === selectedPickupId) ?? pickups[0];

  return (
    <div className="map-panel">
      <div className="map-legend">
        <span className="legend-item">
          <span className="legend-dot dot-center" /> Hub
        </span>
        <span className="legend-item">
          <span className="legend-dot dot-shelter" /> Shelter (P1–P5)
        </span>
        <span className="legend-item">
          <span className="legend-dot dot-volunteer" />{' '}
          {volunteerCoords ? 'Your Pin (Draggable)' : 'Click map to drop your pin'}
        </span>
      </div>

      <div
        ref={containerRef}
        className="leaflet-map-frame"
        aria-label="Interactive pickup map of collection hubs and shelters"
      />

      {selected && (
        <div className="map-selection-bar">
          <div>
            <strong>
              {selected.center?.name ?? 'Collection Hub'} →{' '}
              {selected.shelter?.name ?? 'Shelter'}
            </strong>
            <div className="muted-text tabular-nums">
              {selected.quantity} {selected.itemType} · {selected.distanceKm} km route
              {selected.volunteerDistanceKm !== undefined
                ? ` · ${selected.volunteerDistanceKm} km from your pin`
                : ''}
            </div>
          </div>
          <div className="inline-controls">
            {selected.center && selected.shelter && (
              <a
                className="refresh-button"
                href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${selected.center.latitude}%2C${selected.center.longitude}%3B${selected.shelter.latitude}%2C${selected.shelter.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={13} aria-hidden="true" />
                <span>Directions</span>
              </a>
            )}
            {onClaimPickup && (
              <button
                type="button"
                className="primary-button"
                disabled={isClaiming}
                onClick={() => onClaimPickup(selected.pickupId)}
              >
                <Hand size={14} aria-hidden="true" />
                <span>Claim Selected</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
