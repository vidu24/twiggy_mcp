export interface Coordinates {
  lat: number;
  lng: number;
}

/** Exact city center averages computed from official data/twiggy_genie_v1/restaurants.json. */
export const CITY_CENTERS: Record<string, Coordinates> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

const CITY_CENTERS_LOWER: Record<string, Coordinates> = Object.fromEntries(
  Object.entries(CITY_CENTERS).map(([city, coords]) => [city.toLowerCase(), coords]),
);

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function estimateTravelMinutes(distanceKm: number): number {
  return Math.max(5, Math.round(distanceKm * 4));
}

export function calculateEtaMinutes(prepTimeMins: number, distanceKm: number): number {
  return prepTimeMins + estimateTravelMinutes(distanceKm);
}

export function resolveReferenceCoords(
  city?: string,
  lat?: number,
  lng?: number,
): Coordinates | null {
  if (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    typeof lng === "number" &&
    Number.isFinite(lng)
  ) {
    return { lat, lng };
  }

  if (city) {
    const match = CITY_CENTERS_LOWER[city.trim().toLowerCase()];
    if (match) {
      return match;
    }
  }

  return null;
}
