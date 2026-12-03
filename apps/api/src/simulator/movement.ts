import { redis, redisSub } from '../redis/client.js';
import { Channels } from '../redis/pubsub.js';
import { upsertRiderLocation, setRiderStatus, getRider } from '../domain/riders.js';
import { acceptOrder } from '../domain/dispatch.js';
import { updateOrderState, appendAttemptedRider } from '../domain/orders.js';
import { startDispatch } from '../domain/dispatch.js';

interface SimRider {
  id: string;
  lat: number;
  lng: number;
  route: [number, number][]; // [lng,lat]
  idx: number;
  targetLat: number;
  targetLng: number;
}

const simRiders = new Map<string, SimRider>();
const pendingTimers = new Set<NodeJS.Timeout>();
let intervalHandle: NodeJS.Timeout | null = null;
let acceptRate = 0.7;
const simulatedIds = new Set<string>();

function randomDhaka() {
  return {
    lat: 23.8103 + (Math.random() - 0.5) * 0.12,
    lng: 90.4125 + (Math.random() - 0.5) * 0.12,
  };
}

async function fetchRoute(lat: number, lng: number, tLat: number, tLng: number): Promise<[number, number][] | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${lng},${lat};${tLng},${tLat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as { routes?: { geometry?: { coordinates?: [number, number][] } }[] };
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (!coords || coords.length === 0) return null;
    return coords;
  } catch {
    return null;
  }
}

function straightLine(lat: number, lng: number, tLat: number, tLng: number): [number, number][] {
  const steps = 20;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    pts.push([lng + (tLng - lng) * f, lat + (tLat - lat) * f]);
  }
  return pts;
}

async function ensureRoute(r: SimRider) {
  if (r.route.length > 0 && r.idx < r.route.length - 1) return;
  const t = randomDhaka();
  r.targetLat = t.lat;
  r.targetLng = t.lng;
  const route = await fetchRoute(r.lat, r.lng, t.lat, t.lng);
  r.route = route ?? straightLine(r.lat, r.lng, t.lat, t.lng);
  r.idx = 0;
}

async function tick() {
  for (const r of simRiders.values()) {
    const rider = await getRider(r.id);
    if (!rider || rider.status !== 'ONLINE') continue;
    await ensureRoute(r);
    if (r.idx < r.route.length - 1) {
      r.idx += 1;
    }
    const [lng, lat] = r.route[r.idx]!;
    r.lat = lat;
    r.lng = lng;
    await upsertRiderLocation(r.id, lat, lng);
  }
}

export function registerSimulatedRider(id: string, lat: number, lng: number) {
  simulatedIds.add(id);
  simRiders.set(id, { id, lat, lng, route: [], idx: 0, targetLat: lat, targetLng: lng });
}

export function startSimulator(opts: { acceptRate?: number; speedKmh?: number } = {}) {
  acceptRate = opts.acceptRate ?? acceptRate;
  if (intervalHandle) return;
  intervalHandle = setInterval(() => {
    void tick();
  }, 2000);
}

export function stopSimulator() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
  for (const t of pendingTimers) clearTimeout(t);
  pendingTimers.clear();
}

// offer handling
redisSub.subscribe(Channels.DISPATCH_OFFER);
redisSub.on('message', (channel: string, message: string) => {
  if (channel !== Channels.DISPATCH_OFFER) return;
  let payload: any;
  try {
    payload = JSON.parse(message);
  } catch {
    return;
  }
  const riderId = payload?.riderId as string | undefined;
  const orderId = payload?.orderId as string | undefined;
  if (!riderId || !orderId) return;
  if (!simulatedIds.has(riderId)) return;

  const delay = 2000 + Math.random() * 2000;
  const willAccept = Math.random() < acceptRate;

  const timer = setTimeout(async () => {
    pendingTimers.delete(timer);
    if (willAccept) {
      await acceptOrder(orderId, riderId).catch(() => undefined);
    } else {
      // decline
      const holder = await redis.get(`order:offer:${orderId}`);
      if (holder === riderId) {
        await redis.del(`order:offer:${orderId}`);
      }
      await updateOrderState(orderId, 'DECLINE').catch(() => undefined);
      await appendAttemptedRider(orderId, riderId).catch(() => undefined);
      const order = await (await import('../domain/orders.js')).getOrder(orderId);
      if (order && order.attemptedRiderIds.length < 3) {
        await startDispatch(orderId).catch(() => undefined);
      } else {
        await updateOrderState(orderId, 'EXHAUST').catch(() => undefined);
      }
    }
  }, willAccept ? delay : 1000 + Math.random() * 2000);
  pendingTimers.add(timer);
});
