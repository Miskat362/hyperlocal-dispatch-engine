import { eq, inArray } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { riders } from '../db/schema.js';
import { publish, Channels } from '../redis/pubsub.js';
import type { Rider, RiderStatus } from '@logistics/shared';

function toRider(row: typeof riders.$inferSelect): Rider {
  return {
    id: row.id,
    name: row.name,
    status: row.status as RiderStatus,
    lat: row.lat,
    lng: row.lng,
    lastSeen: row.lastSeen ? row.lastSeen.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createRider(name: string, lat = 0, lng = 0): Promise<Rider> {
  const rows = await db
    .insert(riders)
    .values({ name, lat, lng, status: 'OFFLINE' })
    .returning();
  return toRider(rows[0]!);
}

export async function getRider(id: string): Promise<Rider | null> {
  const rows = await db.select().from(riders).where(eq(riders.id, id));
  const row = rows[0];
  return row ? toRider(row) : null;
}

export async function setRiderStatus(id: string, status: RiderStatus): Promise<void> {
  await db.update(riders).set({ status, lastSeen: new Date() }).where(eq(riders.id, id));
}

export async function upsertRiderLocation(
  id: string,
  lat: number,
  lng: number,
  heading?: number,
  status?: string,
): Promise<void> {
  await db
    .update(riders)
    .set({
      lat,
      lng,
      lastSeen: new Date(),
      location: sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)` as unknown as string,
    })
    .where(eq(riders.id, id));
  void publish(Channels.RIDER_LOCATION, {
    riderId: id,
    lat,
    lng,
    heading: heading ?? 0,
    status: status ?? 'ONLINE',
    timestamp: new Date().toISOString(),
  });
}

export async function listActiveRiders(): Promise<Rider[]> {
  const rows = await db.select().from(riders).where(inArray(riders.status, ['ONLINE', 'ON_DELIVERY']));
  return rows.map(toRider);
}
