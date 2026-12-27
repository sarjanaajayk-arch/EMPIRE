import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Navigation, RefreshCw, Edit3, Search, Check } from 'lucide-react';
import type { GeoCoordinates } from '../../types';
import { HYDERABAD_POPULAR_AREAS } from '../../constants/skills';
import { lookupPlaceCoordinates } from '../../utils/matching';
import { Button } from './Button';

interface LocationMapPickerProps {
  coordinates: GeoCoordinates;
  address: string;
  radiusKm?: number;
  showRadiusCircle?: boolean;
  onChange: (coords: GeoCoordinates, address: string) => void;
  onSave?: (coords: GeoCoordinates, address: string) => void;
  saveLabel?: string;
  compact?: boolean;
}

export function LocationMapPicker({
  coordinates,
  address,
  radiusKm = 5,
  showRadiusCircle = true,
  onChange,
  onSave,
  saveLabel = 'Save',
  compact = false,
}: LocationMapPickerProps) {
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [locating, setLocating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  const handleLocateGps = () => {
    if (!navigator.geolocation) {
      setStatusMessage('GPS is not supported in this browser. Select an area or type your address.');
      return;
    }
    setLocating(true);
    setStatusMessage('Finding your current location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextCoords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        let resolvedLabel = 'Current GPS Location';
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nextCoords.lat}&lon=${nextCoords.lng}`,
          );
          if (res.ok) {
            const data = (await res.json()) as { display_name?: string };
            if (data.display_name) {
              resolvedLabel = data.display_name.split(',').slice(0, 3).join(',').trim();
            }
          }
        } catch {
          // Offline fallback without exposing raw coordinates
        }
        onChange(nextCoords, resolvedLabel);
        setStatusMessage('Location updated on map.');
        setLocating(false);
      },
      () => {
        setStatusMessage('Location permission denied. Tap the map or search an area below.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleFindOnMap = async () => {
    const clean = address.trim();
    if (!clean) {
      setStatusMessage('Type an area or locality name first.');
      return;
    }
    setSearching(true);
    setStatusMessage('Locating place on map...');
    try {
      const result = await lookupPlaceCoordinates(clean, HYDERABAD_POPULAR_AREAS);
      if (result) {
        onChange(result.coords, result.resolvedAddress);
        setStatusMessage(`Showing "${result.resolvedAddress}" on map.`);
      } else {
        setStatusMessage('Could not pinpoint on map, keeping your entered location.');
      }
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [coordinates.lat, coordinates.lng],
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'custom-emerald-pin',
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:#00e09e;border:3px solid #041510;box-shadow:0 0 18px rgba(0,224,158,0.85);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });

    const marker = L.marker([coordinates.lat, coordinates.lng], {
      icon: pinIcon,
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const p = marker.getLatLng();
      onChange(
        { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) },
        address || 'Pinned Map Location',
      );
      setStatusMessage('Pin moved on map.');
    });

    map.on('click', (evt: L.LeafletMouseEvent) => {
      const next = {
        lat: Number(evt.latlng.lat.toFixed(6)),
        lng: Number(evt.latlng.lng.toFixed(6)),
      };
      onChange(next, address || 'Pinned Map Location');
      setStatusMessage('Selected location on map.');
    });

    const circle = L.circle([coordinates.lat, coordinates.lng], {
      radius: radiusKm * 1000,
      color: '#00e09e',
      fillColor: '#00e09e',
      fillOpacity: 0.14,
      weight: 1.5,
    });
    if (showRadiusCircle) circle.addTo(map);

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // Initialize map instance once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker) return;

    marker.setLatLng([coordinates.lat, coordinates.lng]);
    if (circle) {
      circle.setLatLng([coordinates.lat, coordinates.lng]);
      circle.setRadius(radiusKm * 1000);
      if (showRadiusCircle && !map.hasLayer(circle)) {
        circle.addTo(map);
      } else if (!showRadiusCircle && map.hasLayer(circle)) {
        map.removeLayer(circle);
      }
    }
    map.setView([coordinates.lat, coordinates.lng], map.getZoom(), { animate: true });
  }, [coordinates.lat, coordinates.lng, radiusKm, showRadiusCircle]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('auto');
            handleLocateGps();
          }}
          className={`flex h-11 items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'auto'
              ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
              : 'bg-[#121714] border-white/10 text-[#c8d0cc] hover:border-white/20'
          }`}
        >
          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
          Auto Locate on Map
        </button>
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`flex h-11 items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'manual'
              ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
              : 'bg-[#121714] border-white/10 text-[#c8d0cc] hover:border-white/20'
          }`}
        >
          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
          Manual Entry
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-white/12">
        <div
          ref={mapContainerRef}
          className={`w-full ${compact ? 'h-48' : 'h-56 sm:h-64'}`}
        />
        <button
          type="button"
          onClick={handleLocateGps}
          aria-label="Refresh GPS location"
          className="absolute top-3 right-3 z-[400] flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#050706]/85 px-2.5 text-[11px] font-semibold text-[#00e09e] backdrop-blur-md hover:bg-[#0c1411]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${locating ? 'animate-spin' : ''}`} />
          {locating ? 'Locating' : 'Refresh'}
        </button>
      </div>

      {/* Clean Current Address box — zero raw latitude/longitude numbers */}
      <div className="rounded-2xl border border-white/10 bg-[#0d110f] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#00e09e]">
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            Current Address
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#00e09e]" />
            <input
              type="text"
              value={address}
              onChange={(e) => onChange(coordinates, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFindOnMap();
                }
              }}
              placeholder="Enter area, road, or landmark"
              className="h-11 w-full rounded-xl border border-white/10 bg-[#121714] pl-9 pr-3 text-sm text-[#f2f5f3] placeholder-[#6c7772] focus:border-[#00e09e] focus:outline-none"
            />
          </div>
          <Button
            variant="outlineBrand"
            size="md"
            loading={searching}
            onClick={handleFindOnMap}
          >
            <Search className="h-3.5 w-3.5" />
            Show on Map
          </Button>
        </div>

        {statusMessage && (
          <p className="text-[11px] text-[#8f9a94]">{statusMessage}</p>
        )}

        {onSave && (
          <div className="pt-1 flex justify-end">
            <Button
              size="sm"
              onClick={() => onSave(coordinates, address)}
            >
              <Check className="h-3.5 w-3.5" />
              {saveLabel}
            </Button>
          </div>
        )}
      </div>

      {/* Quick Hyderabad area presets */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-[#7c8782]">
          Quick select nearby area
        </p>
        <div className="flex flex-wrap gap-1.5">
          {HYDERABAD_POPULAR_AREAS.slice(0, 8).map((area) => {
            const active = address.toLowerCase().includes(area.label.toLowerCase());
            return (
              <button
                key={area.label}
                type="button"
                onClick={() => {
                  onChange(
                    { lat: area.lat, lng: area.lng },
                    `${area.label}, Hyderabad`,
                  );
                  setStatusMessage(`Pinned ${area.label} on map.`);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#00e09e]/15 border-[#00e09e]/50 text-[#00e09e]'
                    : 'bg-[#121714] border-white/8 text-[#b4beb9] hover:border-white/20 hover:text-white'
                }`}
              >
                {area.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
