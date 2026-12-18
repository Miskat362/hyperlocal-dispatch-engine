import 'dotenv/config';
import { performance } from 'node:perf_hooks';

import { db, sqlClient } from '../../src/db/client.js';
import { redis } from '../../src/redis/client.js';
import { createRider, setRiderStatus } from '../../src/domain/riders.js';
import { createOrder, updateOrderState } from '../../src/domain/orders.js';
import { acceptOrder } from '../../src/domain/dispatch.js';

const CONCURRENCY = 20;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[idx]!;
}

async function main(): Promise<void> {
  const rider = await createRider('bench-rider', 23.8103, 90.4125);
  await setRiderStatus(rider.id, 'ONLINE');

  const order = await createOrder({
    customerId: 'bench-customer',
    pickupLat: 23.8103,
    pickupLng: 90.4125,
    dropoffLat: 23.82,
    dropoffLng: 90.42,
  });
  await updateOrderState(order.id, 'DISPATCH');
  await updateOrderState(order.id, 'OFFER', rider.id);
  await redis.set(`order:offer:${order.id}`, rider.id, 'EX', 15);

  const wallStart = performance.now();
  const tasks = Array.from({ length: CONCURRENCY }, () => {
    const t0 = performance.now();
    return acceptOrder(order.id, rider.id).then((res) => ({
      ok: res.ok,
      reason: res.reason ?? null,
      latency: performance.now() - t0,
    }));
  });
  const results = await Promise.all(tasks);
  const wallMs = performance.now() - wallStart;

  const wins = results.filter((r) => r.ok);
  const rejects = results.filter((r) => !r.ok);
  const latencies = results.map((r) => r.latency).sort((a, b) => a - b);

  console.log('=== Concurrency Race-Condition Benchmark ===');
  console.log(`Concurrency:        ${CONCURRENCY}`);
  console.log(`Winners (accepted): ${wins.length}`);
  console.log(`Rejected:           ${rejects.length}`);
  console.log(`Reject reasons:     ${[...new Set(rejects.map((r) => r.reason))].join(', ') || 'none'}`);
  console.log(`Wall time (ms):     ${wallMs.toFixed(2)}`);
  console.log(`Latency min (ms):   ${latencies[0]!.toFixed(2)}`);
  console.log(`Latency avg (ms):   ${(latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2)}`);
  console.log(`Latency p95 (ms):   ${percentile(latencies, 0.95).toFixed(2)}`);
  console.log(`Latency p99 (ms):   ${percentile(latencies, 0.99).toFixed(2)}`);
  console.log(`Latency max (ms):   ${latencies[latencies.length - 1]!.toFixed(2)}`);

  if (wins.length !== 1 || rejects.length !== CONCURRENCY - 1) {
    throw new Error(`Race assertion failed: expected 1 win / ${CONCURRENCY - 1} rejects, got ${wins.length} / ${rejects.length}`);
  }

  // cleanup
  await redis.del(`order:offer:${order.id}`);
  await sqlClient`delete from order_events where order_id = ${order.id}`;
  await sqlClient`delete from orders where id = ${order.id}`;
  await sqlClient`delete from riders where id = ${rider.id}`;
  await redis.quit();
  await sqlClient.end();
  console.log('Cleanup complete.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});