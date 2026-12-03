import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { orders, orderEvents } from '../db/schema.js';
import { transition } from './state-machine.js';
import { publish, Channels } from '../redis/pubsub.js';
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
  const event = await recordOrderEvent(row.id, null, 'CREATED', 'CREATE', null);
  const order = toOrder(row);
  void publish(Channels.ORDER_STATE_CHANGED, {
    orderId: order.id,
    state: order.state,
    riderId: order.riderId,
    updatedAt: order.updatedAt,
  });
  void publish(Channels.ORDER_EVENT, event);
  return order;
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
): Promise<import('@logistics/shared').OrderEventRecord> {
  const rows = await db
    .insert(orderEvents)
    .values({
      orderId,
      fromState,
      toState,
      event,
      riderId: riderId ?? null,
    })
    .returning();
  const row = rows[0]!;
  return {
    id: row.id,
    orderId: row.orderId,
    fromState: (row.fromState as OrderState | null) ?? null,
    toState: row.toState as OrderState,
    event: row.event as OrderEvent,
    riderId: row.riderId ?? null,
    createdAt: row.createdAt.toISOString(),
  };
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
  const rec = await recordOrderEvent(id, order.state, toState, event, riderId ?? null);
  const updatedOrder = toOrder(updated);
  void publish(Channels.ORDER_STATE_CHANGED, {
    orderId: updatedOrder.id,
    state: updatedOrder.state,
    riderId: updatedOrder.riderId,
    updatedAt: updatedOrder.updatedAt,
  });
  void publish(Channels.ORDER_EVENT, rec);
  return updatedOrder;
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
