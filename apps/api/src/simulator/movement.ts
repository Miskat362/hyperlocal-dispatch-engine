import { redis, redisSub } from '../redis/client.js';
import { Channels } from '../redis/pubsub.js';
import { upsertRiderLocation, setRiderStatus, getRider } from '../domain/riders.js';
import { acceptOrder } from '../domain/dispatch.js';
import { updateOrderState, getOrder, appendAttemptedRider } from '../domain/orders.js';
import { startDispatch } from '../domain/dispatch.js';
import { addRiderGeo, removeRiderGeo } from '../redis/geo.js';

interface SimRider {
  id: string;
  lat: number;
  lng: number;
  route: [number, number][]; // [lng,lat]
  idx: number;
  targetLat: number;
  targetLng: number;
  phase: 'ROAM' | 'TO_PICKUP' | 'TO_DROPOFF';
  orderId: string | null;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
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

async function setRoute(r: SimRider, tLat: number, tLng: number) {
  r.targetLat = tLat;
  r.targetLng = tLng;
  const route = await fetchRoute(r.lat, r.lng, tLat, tLng);
  r.route = route ?? straightLine(r.lat, r.lng, tLat, tLng);
  r.idx = 0;
}

async function ensureRoamRoute(r: SimRider) {
  if (r.route.length > 0 && r.idx < r.route.length - 1) return;
  const t = randomDhaka();
  await setRoute(r, t.lat, t.lng);
}

async function tick() {
  for (const r of simRiders.values()) {
    const rider = await getRider(r.id);
    if (!rider || rider.status === 'OFFLINE') continue;
    if (r.phase === 'ROAM') {
      await ensureRoamRoute(r);
    } else {
      if (r.route.length === 0) {
        const tLat = r.phase === 'TO_PICKUP' ? r.pickupLat : r.dropoffLat;
        const tLng = r.phase === 'TO_PICKUP' ? r.pickupLng : r.dropoffLng;
        await setRoute(r, tLat, tLng);
      }
    }
    if (r.route.length > 0 && r.idx < r.route.length - 1) {
      r.idx += 1;
    }
    if (r.route.length === 0) continue;
    const pt = r.route[r.idx];
    if (!pt) continue;
    const [lng, lat] = pt;
    r.lat = lat;
    r.lng = lng;
    await upsertRiderLocation(r.id, lat, lng);

    // arrival handling for delivery phases
    if (r.phase !== 'ROAM' && r.idx >= r.route.length - 1) {
      if (r.phase === 'TO_PICKUP' && r.orderId) {
        await updateOrderState(r.orderId, 'PICKUP', r.id).catch(() => undefined);
        r.phase = 'TO_DROPOFF';
        r.route = [];
        r.idx = 0;
      } else if (r.phase === 'TO_DROPOFF' && r.orderId) {
        await updateOrderState(r.orderId, 'DELIVER', r.id).catch(() => undefined);
        await setRiderStatus(r.id, 'ONLINE');
        await addRiderGeo(r.id, r.lng, r.lat);
        r.phase = 'ROAM';
        r.orderId = null;
        r.route = [];
        r.idx = 0;
      }
    }
  }
}

export function registerSimulatedRider(id: string, lat: number, lng: number) {
  simulatedIds.add(id);
  void redis.sadd('simulated:riders', id);
  simRiders.set(id, {
    id,
    lat,
    lng,
    route: [],
    idx: 0,
    targetLat: lat,
    targetLng: lng,
    phase: 'ROAM',
    orderId: null,
    pickupLat: lat,
    pickupLng: lng,
    dropoffLat: lat,
    dropoffLng: lng,
  });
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

export async function resetSimulatedRiders() {
  stopSimulator();
  let geoIds: string[] = [];
  let setIds: string[] = [];
  try { geoIds = await redis.zrange('riders:geo', 0, -1); } catch { geoIds = []; }
  try { setIds = await redis.smembers('simulated:riders'); } catch { setIds = []; }
  const ids = new Set<string>([...geoIds, ...setIds, ...simulatedIds]);
  for (const id of ids) {
    await setRiderStatus(id, 'OFFLINE').catch(() => undefined);
    await removeRiderGeo(id).catch(() => undefined);
  }
  await redis.del('simulated:riders').catch(() => undefined);
  simRiders.clear();
  simulatedIds.clear();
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
      const sim = simRiders.get(riderId);
      const order = await getOrder(orderId).catch(() => null);
      if (sim && order) {
        sim.orderId = orderId;
        sim.pickupLat = order.pickupLat;
        sim.pickupLng = order.pickupLng;
        sim.dropoffLat = order.dropoffLat;
        sim.dropoffLng = order.dropoffLng;
        sim.phase = 'TO_PICKUP';
        sim.route = [];
        sim.idx = 0;
        void setRoute(sim, order.pickupLat, order.pickupLng);
      }
    } else {
      // decline
      const holder = await redis.get(`order:offer:${orderId}`);
      if (holder === riderId) {
        await redis.del(`order:offer:${orderId}`);
      }
      await updateOrderState(orderId, 'DECLINE').catch(() => undefined);
      await appendAttemptedRider(orderId, riderId).catch(() => undefined);
      const order = await getOrder(orderId).catch(() => null);
      if (order && order.attemptedRiderIds.length < 3) {
        await startDispatch(orderId).catch(() => undefined);
      } else {
        await updateOrderState(orderId, 'EXHAUST').catch(() => undefined);
      }
    }
  }, willAccept ? delay : 1000 + Math.random() * 2000);
  pendingTimers.add(timer);
});