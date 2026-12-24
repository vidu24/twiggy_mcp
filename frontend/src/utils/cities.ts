import { INDIAN_CITIES } from "../types";

export type SupportedCity = (typeof INDIAN_CITIES)[number];

/** Exact city center averages matching backend/src/utils/geo.ts (data/twiggy_genie_v1). */
export const CITY_CENTERS: Record<SupportedCity, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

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
  return EARTH_RADIUS_KM * c;
}

export function findNearestCity(
  lat: number,
  lng: number,
): { city: SupportedCity; distanceKm: number } {
  let bestCity: SupportedCity = "Bengaluru";
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const city of INDIAN_CITIES) {
    const center = CITY_CENTERS[city];
    const dist = haversineDistanceKm(lat, lng, center.lat, center.lng);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestCity = city;
    }
  }

  return { city: bestCity, distanceKm: Math.round(bestDistance) };
}
