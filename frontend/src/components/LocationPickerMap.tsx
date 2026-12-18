import L from 'leaflet';
import { LocateFixed, MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface LocationPickerMapProps {
  latitude: number;
  longitude: number;
  onChange: (lat: number, lng: number) => void;
  label?: string;
  pinColor?: string;
}

function createPinIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:${color};border:3px solid #ffffff;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(35,47,62,0.4);"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });
}

/**
 * Interactive Leaflet map with a draggable pin and click-to-place coordinate auto-fill.
 */
export function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  label = 'Drag pin or click map to set location',
  pinColor = '#0F766E',
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const startLat = Number.isFinite(latitude) ? latitude : 28.6139;
    const startLng = Number.isFinite(longitude) ? longitude : 77.209;

    const map = L.map(containerRef.current, {
      center: [startLat, startLng],
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([startLat, startLng], {
      draggable: true,
      icon: createPinIcon(pinColor),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      onChangeRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Intentionally initialize once and sync via subsequent effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const current = markerRef.current.getLatLng();
    if (
      Math.abs(current.lat - latitude) > 0.00001 ||
      Math.abs(current.lng - longitude) > 0.00001
    ) {
      markerRef.current.setLatLng([latitude, longitude]);
      mapRef.current.panTo([latitude, longitude]);
    }
  }, [latitude, longitude]);

  function useCurrentLocation() {
    if (!('geolocation' in navigator)) {
      setGeoNotice('Browser location unavailable; drag the pin manually.');
      return;
    }
    setGeoNotice('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        markerRef.current?.setLatLng([nextLat, nextLng]);
        mapRef.current?.setView([nextLat, nextLng], 13);
        onChangeRef.current(nextLat, nextLng);
        setGeoNotice(null);
      },
      () => {
        setGeoNotice('Permission denied; drag the pin or click the map instead.');
      },
      { enableHighAccuracy: false, timeout: 6000 },
    );
  }

  return (
    <div className="picker-box">
      <div className="picker-header">
        <span className="inline-controls">
          <MapPin size={14} aria-hidden="true" />
          <span>{label}</span>
        </span>
        <button type="button" className="refresh-button" onClick={useCurrentLocation}>
          <LocateFixed size={13} aria-hidden="true" />
          <span>Detect</span>
        </button>
      </div>
      <div ref={containerRef} className="leaflet-picker-frame" />
      {geoNotice && <span className="muted-text">{geoNotice}</span>}
    </div>
  );
}
