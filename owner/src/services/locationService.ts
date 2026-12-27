export interface GeoLocationResult {
  latitude: number;
  longitude: number;
  address: string;
}

export async function reverseGeocode(lat: number, lon: number): Promise<string> {
  const response = await fetch(
    `/api/location/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`,
  );
  if (!response.ok) {
    return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  }
  const data = (await response.json()) as { address?: string };
  return data.address?.trim() || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export function locateCurrentBrowserPosition(): Promise<GeoLocationResult> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Location services are not supported in this browser. Please enter your address manually.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = Number(position.coords.latitude.toFixed(6));
        const longitude = Number(position.coords.longitude.toFixed(6));
        try {
          const address = await reverseGeocode(latitude, longitude);
          resolve({ latitude, longitude, address });
        } catch {
          resolve({
            latitude,
            longitude,
            address: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          });
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Switch to Manual Entry or allow location access.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location lookup timed out. Tap the map to pin your salon or enter manually.'));
        } else {
          reject(new Error('Unable to detect GPS location. You can pin your salon on the map or enter manually.'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}
