import { redis } from './client.js';

export async function addRiderGeo(riderId: string, lng: number, lat: number): Promise<void> {
  await redis.geoadd('riders:geo', lng, lat, riderId);
}

export async function removeRiderGeo(riderId: string): Promise<void> {
  await redis.zrem('riders:geo', riderId);
}

export async function nearbyRiders(lng: number, lat: number, radiusKm: number): Promise<string[]> {
  const res = await redis.geosearch('riders:geo', 'FROMLONLAT', lng, lat, 'BYRADIUS', radiusKm, 'km', 'ASC');
  return (res as string[] | null) ?? [];
}
