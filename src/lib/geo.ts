export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

export interface GeoLocationSnapshot extends GeoCoordinates {
  placeLabel?: string;
}

export function getCurrentPosition(
  options: PositionOptions = {
    enableHighAccuracy: true,
    timeout: 8000,
    maximumAge: 30_000,
  }
): Promise<GeoCoordinates | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => resolve(null),
      options
    );
  });
}

function formatPhotonLabel(properties: Record<string, unknown>): string {
  const street = [properties.street, properties.housenumber].filter(Boolean).join(' ');
  const city = [properties.postcode, properties.city || properties.town || properties.village]
    .filter(Boolean)
    .join(' ');
  return [street, city].filter(Boolean).join(', ');
}

export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<string | undefined> {
  const banUrl = `https://api-adresse.data.gouv.fr/reverse/?lon=${encodeURIComponent(
    longitude
  )}&lat=${encodeURIComponent(latitude)}`;

  try {
    const response = await fetch(banUrl);
    if (response.ok) {
      const payload = (await response.json()) as {
        features?: Array<{ properties?: { label?: string } }>;
      };
      const label = payload.features?.[0]?.properties?.label?.trim();
      if (label) return label;
    }
  } catch {
    // Photon is used as a fallback below.
  }

  try {
    const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}`;
    const response = await fetch(photonUrl);
    if (!response.ok) return undefined;
    const payload = (await response.json()) as {
      features?: Array<{ properties?: Record<string, unknown> }>;
    };
    const properties = payload.features?.[0]?.properties;
    const label = properties ? formatPhotonLabel(properties) : '';
    return label || undefined;
  } catch {
    return undefined;
  }
}

export async function captureLocation(): Promise<GeoLocationSnapshot | null> {
  const coordinates = await getCurrentPosition();
  if (!coordinates) return null;

  return {
    ...coordinates,
    placeLabel: await reverseGeocode(coordinates.latitude, coordinates.longitude),
  };
}

export function distanceInMeters(
  first: GeoCoordinates,
  second: GeoCoordinates
): number {
  const earthRadius = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const latitude1 = toRadians(first.latitude);
  const latitude2 = toRadians(second.latitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
