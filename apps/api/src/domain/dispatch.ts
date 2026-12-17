import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'bullmq';
import { eq, and } from 'drizzle-orm';
import { redis } from '../redis/client.js';
import { db } from '../db/client.js';
import { orders } from '../db/schema.js';
import { nearbyRiders, removeRiderGeo } from '../redis/geo.js';
import { publish, Channels } from '../redis/pubsub.js';
import { enqueueTimeout, cancelTimeout, dispatchQueue } from '../queues/dispatch-queue.js';
import { getOrder, updateOrderState, recordOrderEvent, appendAttemptedRider } from './orders.js';
import { setRiderStatus } from './riders.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const luaScript = fs.readFileSync(path.join(__dirname, '..', 'queues', 'lua', 'accept.lua'), 'utf8');

const timeoutJobByOrder = new Map<string, string>();
const OFFER_TTL_SECONDS = 15;
const RADIUS_KM = 5;

export interface AcceptResult {
  ok: boolean;
  reason?: string;
}

export async function startDispatch(orderId: string): Promise<void> {
  let order = await getOrder(orderId);
  if (!order) throw new Error('order not found');

  if (order.state === 'CREATED') {
    order = await updateOrderState(orderId, 'DISPATCH');
  }
  if (order.state !== 'DISPATCHING') return;

  const candidates = await nearbyRiders(order.pickupLng, order.pickupLat, RADIUS_KM);
  const attempted = new Set(order.attemptedRiderIds);
  const available = candidates.filter((r) => !attempted.has(r));

  if (available.length === 0) {
    await updateOrderState(orderId, 'EXHAUST');
    return;
  }

  const riderId = available[0]!;
  await redis.set(`order:offer:${orderId}`, riderId, 'EX', OFFER_TTL_SECONDS);
  const updated = await updateOrderState(orderId, 'OFFER', riderId);

  const attempt = order.attemptedRiderIds.length + 1;
  const jobId = await enqueueTimeout(orderId, attempt, riderId);
  timeoutJobByOrder.set(orderId, jobId);

  void publish(Channels.DISPATCH_OFFER, {
    orderId,
    riderId,
    pickupLat: updated.pickupLat,
    pickupLng: updated.pickupLng,
    dropoffLat: updated.dropoffLat,
    dropoffLng: updated.dropoffLng,
    expiresAt: new Date(Date.now() + OFFER_TTL_SECONDS * 1000).toISOString(),
  });
}

export async function handleOfferTimeout(orderId: string, _attempt: number, riderId: string): Promise<void> {
  const holder = await redis.get(`order:offer:${orderId}`);
  // Allow timeout handling even if the offer key has expired, as long as the
  // order is still OFFERED and no other rider holds it.
  if (holder !== null && holder !== riderId) return; // already accepted or reassigned

  await redis.del(`order:offer:${orderId}`);

  const order = await getOrder(orderId);
  if (!order || order.state !== 'OFFERED') return;

  await updateOrderState(orderId, 'TIMEOUT');
  await appendAttemptedRider(orderId, riderId);

  const updated = await getOrder(orderId);
  if (!updated) return;

  if (updated.attemptedRiderIds.length >= 3) {
    await updateOrderState(orderId, 'EXHAUST');
    return;
  }
  await startDispatch(orderId);
}

export async function acceptOrder(orderId: string, riderId: string): Promise<AcceptResult> {
  const result = await redis.eval(luaScript, 1, `order:offer:${orderId}`, riderId);
  if (result !== 1) {
    return { ok: false, reason: 'not_holder' };
  }

  const updatedRows = await db
    .update(orders)
    .set({ state: 'ACCEPTED', riderId, updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.state, 'OFFERED')))
    .returning();
  const updated = updatedRows[0];
  if (!updated) {
    return { ok: false, reason: 'stale' };
  }

  await setRiderStatus(riderId, 'ON_DELIVERY');
  await removeRiderGeo(riderId);

  await recordOrderEvent(orderId, 'OFFERED', 'ACCEPTED', 'ACCEPT', riderId);

  const jobId = timeoutJobByOrder.get(orderId);
  if (jobId) {
    await cancelTimeout(jobId);
    timeoutJobByOrder.delete(orderId);
  }

  const order = await getOrder(orderId);
  if (order) {
    void publish(Channels.ORDER_STATE_CHANGED, {
      orderId: order.id,
      state: order.state,
      riderId: order.riderId,
      updatedAt: order.updatedAt,
    });
  }

  // Immediately switch simulated rider to TO_PICKUP (in addition to pub/sub).
  try {
    const movement = await import('../simulator/movement.js');
    await movement.onOrderAccepted(riderId, orderId).catch(() => undefined);
  } catch {
    // movement module may be unavailable in some test contexts
  }

  return { ok: true };
}

export function startDispatchWorker(): Worker {
  const worker = new Worker(
    'dispatch',
    async (job) => {
      if (job.name === 'offer-timeout') {
        await handleOfferTimeout(job.data.orderId, job.data.attempt, job.data.riderId);
      }
    },
    { connection: redis.duplicate() },
  );
  return worker;
}
