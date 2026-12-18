import L from 'leaflet';
import { Hand } from 'lucide-react';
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

function makeCircleIcon(color: string, label: string, size = 24): L.DivIcon {
  return L.divIcon({
    className: 'custom-route-marker',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(35,47,62,0.35);">${label}</div>`,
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

/**
 * Interactive Leaflet map plotting collection centers, shelters, route lines, and draggable volunteer pin.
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
  const hasFitBoundsRef = useRef(false);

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
      hasFitBoundsRef.current = false;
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

    // Draw pickup route lines first
    for (const p of pickups) {
      if (!p.center || !p.shelter) continue;
      const isSelected = p.pickupId === activeId;
      const line = L.polyline(
        [
          [p.center.latitude, p.center.longitude],
          [p.shelter.latitude, p.shelter.longitude],
        ],
        {
          color: isSelected ? '#FF9900' : '#0F766E',
          weight: isSelected ? 4.5 : 2.5,
          opacity: isSelected ? 0.95 : 0.65,
          dashArray: isSelected ? undefined : '6 6',
        },
      );
      line.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectRef.current(p.pickupId);
      });
      line.bindTooltip(`${p.quantity} ${p.itemType} (${p.distanceKm} km)`, { sticky: true });
      line.addTo(group);
    }

    // Draw centers & shelters
    for (const p of pickups) {
      if (p.center && !seenCenters.has(p.center.centerId)) {
        seenCenters.add(p.center.centerId);
        const pos: L.LatLngExpression = [p.center.latitude, p.center.longitude];
        boundsPoints.push(pos);
        const m = L.marker(pos, { icon: makeCircleIcon('#232F3E', 'H', 26) });
        m.bindPopup(`<strong>${p.center.name}</strong><br/>${p.center.address}`);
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
          `<strong>${p.shelter.name}</strong> (Priority ${p.shelter.priority})<br/>${p.shelter.address}`,
        );
        m.on('click', () => onSelectRef.current(p.pickupId));
        m.addTo(group);
      }
    }

    // Draggable volunteer pin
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

    if (boundsPoints.length > 0 && !hasFitBoundsRef.current) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 13 });
      hasFitBoundsRef.current = true;
    }
  }, [pickups, volunteerCoords, selectedPickupId]);

  const selected = pickups.find((p) => p.pickupId === selectedPickupId) ?? pickups[0];

  return (
    <div className="map-panel">
      <div className="map-legend">
        <span className="legend-item">
          <span className="legend-dot dot-center" /> Hub (Center)
        </span>
        <span className="legend-item">
          <span className="legend-dot dot-shelter" /> Shelter (Urgency)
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
            <div className="muted-text">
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
                rel="noreferrer"
              >
                Directions ↗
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
