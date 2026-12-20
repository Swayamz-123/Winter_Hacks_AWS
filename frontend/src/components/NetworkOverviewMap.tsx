import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { Center, PickupTask, Shelter } from '../types/domain';

interface NetworkOverviewMapProps {
  centers: Center[];
  shelters: Shelter[];
  openPickups: PickupTask[];
  activePickups?: PickupTask[];
  availableByCenter?: Map<string, number>;
}

function makeNodeIcon(color: string, label: string, size = 24): L.DivIcon {
  const safe = label.replace(/[<>&"']/g, '');
  return L.divIcon({
    className: 'network-node-icon',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-family:var(--font-mono);font-size:10px;font-weight:600;box-shadow:0 2px 6px rgba(19,35,56,0.28);">${safe}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function buildPopup(title: string, badge: string, detail: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.fontFamily = 'var(--font-sans)';
  wrap.style.fontSize = '12px';

  const heading = document.createElement('strong');
  heading.textContent = title;
  wrap.appendChild(heading);

  const tag = document.createElement('span');
  tag.textContent = ` · ${badge}`;
  tag.style.color = '#526477';
  wrap.appendChild(tag);

  wrap.appendChild(document.createElement('br'));

  const sub = document.createElement('span');
  sub.textContent = detail;
  sub.style.color = '#526477';
  wrap.appendChild(sub);

  return wrap;
}

/**
 * Operational network map plotting all collection centers, shelters, and pickup routes via Leaflet.
 */
export function NetworkOverviewMap({
  centers,
  shelters,
  openPickups,
  activePickups = [],
  availableByCenter,
}: NetworkOverviewMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef<string>('');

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

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      fittedRef.current = '';
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: L.LatLngExpression[] = [];
    const centerMap = new Map(centers.map((c) => [c.centerId, c]));
    const shelterMap = new Map(shelters.map((s) => [s.shelterId, s]));

    // Draw routes first so markers sit cleanly above lines
    const routes = [
      ...openPickups.map((p) => ({ pickup: p, isOpen: true })),
      ...activePickups.map((p) => ({ pickup: p, isOpen: false })),
    ];

    for (const { pickup, isOpen } of routes) {
      const c = pickup.center ?? centerMap.get(pickup.centerId);
      const s = pickup.shelter ?? shelterMap.get(pickup.shelterId);
      if (!c || !s) continue;

      const line = L.polyline(
        [
          [c.latitude, c.longitude],
          [s.latitude, s.longitude],
        ],
        {
          color: isOpen ? '#34796C' : '#D99551',
          weight: isOpen ? 2.5 : 3.25,
          opacity: isOpen ? 0.78 : 0.92,
          dashArray: isOpen ? '6 6' : undefined,
        },
      );
      line.bindTooltip(
        `${pickup.status} · ${pickup.quantity} ${pickup.itemType} (${pickup.distanceKm} km)`,
        { sticky: true },
      );
      line.addTo(group);
    }

    for (const c of centers) {
      const pos: L.LatLngExpression = [c.latitude, c.longitude];
      bounds.push(pos);
      const avail = availableByCenter?.get(c.centerId);
      const detail =
        avail !== undefined ? `${avail} units available · ${c.address}` : c.address;
      L.marker(pos, { icon: makeNodeIcon('#173D37', 'H', 26) })
        .bindPopup(buildPopup(c.name, 'Hub', detail))
        .addTo(group);
    }

    for (const s of shelters) {
      const pos: L.LatLngExpression = [s.latitude, s.longitude];
      bounds.push(pos);
      const color = s.priority === 1 ? '#C44C4C' : '#D99551';
      L.marker(pos, { icon: makeNodeIcon(color, `P${s.priority}`, 26) })
        .bindPopup(buildPopup(s.name, `Shelter P${s.priority}`, s.address))
        .addTo(group);
    }

    const boundsKey = `${centers.map((c) => c.centerId).join(',')}|${shelters.map((s) => s.shelterId).join(',')}`;
    if (bounds.length > 0 && fittedRef.current !== boundsKey) {
      fittedRef.current = boundsKey;
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 13 });
    }
  }, [centers, shelters, openPickups, activePickups, availableByCenter]);

  return (
    <div className="stack-sm">
      <div
        ref={containerRef}
        className="leaflet-map-frame leaflet-map-frame-sm"
        aria-label="Interactive relief network map showing collection centers, shelters, and routes"
      />
      <div className="map-legend">
        <span className="legend-item">
          <span className="legend-dot" style={{ background: '#173D37' }} /> Collection hub
        </span>
        <span className="legend-item">
          <span className="legend-dot" style={{ background: '#C44C4C' }} /> Shelter (P1)
        </span>
        <span className="legend-item">
          <span className="legend-dot" style={{ background: '#D99551' }} /> Shelter (P2+) / Active run
        </span>
        <span className="legend-item">
          <span className="legend-dot" style={{ background: '#34796C' }} /> Open route
        </span>
      </div>
    </div>
  );
}
