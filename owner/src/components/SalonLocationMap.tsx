import L from 'leaflet';
import { useEffect, useRef } from 'react';

interface SalonLocationMapProps {
  latitude: number;
  longitude: number;
  interactive?: boolean;
  onPositionChange?: (lat: number, lng: number) => void;
  heightClass?: string;
}

const PIN_ICON = L.divIcon({
  className: 'beast-salon-pin',
  html: `<div style="width:26px;height:26px;border-radius:9999px;background:#00f2ad;border:3px solid #04140f;box-shadow:0 0 18px rgba(0,242,173,0.75);display:flex;align-items:center;justify-content:center;"><div style="width:7px;height:7px;border-radius:9999px;background:#04140f;"></div></div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

export function SalonLocationMap({
  latitude,
  longitude,
  interactive = true,
  onPositionChange,
  heightClass = 'h-48',
}: SalonLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onPositionChange);
  onChangeRef.current = onPositionChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [latitude, longitude],
      zoom: 15,
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([latitude, longitude], {
      icon: PIN_ICON,
      draggable: interactive,
    }).addTo(map);

    if (interactive) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      map.on('click', (event: L.LeafletMouseEvent) => {
        const lat = Number(event.latlng.lat.toFixed(6));
        const lng = Number(event.latlng.lng.toFixed(6));
        marker.setLatLng([lat, lng]);
        onChangeRef.current?.(lat, lng);
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [interactive]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const current = marker.getLatLng();
    if (Math.abs(current.lat - latitude) > 0.00001 || Math.abs(current.lng - longitude) > 0.00001) {
      marker.setLatLng([latitude, longitude]);
      map.setView([latitude, longitude], Math.max(map.getZoom(), 14), { animate: true });
    }
  }, [latitude, longitude]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} overflow-hidden rounded-xl border border-white/10`}
      aria-label="Interactive salon location map"
    />
  );
}
