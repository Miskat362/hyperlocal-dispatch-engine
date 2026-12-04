import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { orders, orderEvents } from '../db/schema.js';
import { transition } from './state-machine.js';
import type { Order, OrderState, OrderEvent } from '@logistics/shared';

function toOrder(row: typeof orders.$inferSelect): Order {
  return {
    id: row.id,
    customerId: row.customerId,
    pickupLat: row.pickupLat,
    pickupLng: row.pickupLng,
    dropoffLat: row.dropoffLat,
    dropoffLng: row.dropoffLng,
    state: row.state as OrderState,
    riderId: row.riderId ?? null,
    attemptedRiderIds: row.attemptedRiderIds ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createOrder(input: {
  customerId: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
}): Promise<Order> {
  const rows = await db
    .insert(orders)
    .values({
      customerId: input.customerId,
      pickupLat: input.pickupLat,
      pickupLng: input.pickupLng,
      dropoffLat: input.dropoffLat,
      dropoffLng: input.dropoffLng,
      state: 'CREATED',
    })
    .returning();
  const row = rows[0]!;
  await recordOrderEvent(row.id, null, 'CREATED', 'CREATE', null);
  return toOrder(row);
}

export async function getOrder(id: string): Promise<Order | null> {
  const rows = await db.select().from(orders).where(eq(orders.id, id));
  const row = rows[0];
  return row ? toOrder(row) : null;
}

export async function recordOrderEvent(
  orderId: string,
  fromState: OrderState | null,
  toState: OrderState,
  event: OrderEvent,
  riderId: string | null,
): Promise<void> {
  await db.insert(orderEvents).values({
    orderId,
    fromState: fromState,
    toState,
    event,
    riderId: riderId ?? null,
  });
}

export async function updateOrderState(
  id: string,
  event: OrderEvent,
  riderId?: string | null,
): Promise<Order> {
  const order = await getOrder(id);
  if (!order) throw new Error('order not found');
  const toState = transition(order.state, event);
  if (!toState) throw new Error(`invalid transition ${order.state} on ${event}`);
  const updatedRows = await db
    .update(orders)
    .set({
      state: toState,
      riderId: riderId !== undefined ? (riderId ?? null) : order.riderId,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, id))
    .returning();
  const updated = updatedRows[0]!;
  await recordOrderEvent(id, order.state, toState, event, riderId ?? null);
  return toOrder(updated);
}

export async function appendAttemptedRider(orderId: string, riderId: string): Promise<void> {
  const order = await getOrder(orderId);
  if (!order) throw new Error('order not found');
  if (order.attemptedRiderIds.includes(riderId)) return;
  await db
    .update(orders)
    .set({ attemptedRiderIds: [...order.attemptedRiderIds, riderId], updatedAt: new Date() })
    .where(eq(orders.id, orderId));
}
