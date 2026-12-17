import { redis, redisSub } from '../redis/client.js';
import { Channels } from '../redis/pubsub.js';
import { upsertRiderLocation, setRiderStatus, getRider } from '../domain/riders.js';
import { acceptOrder } from '../domain/dispatch.js';
import { updateOrderState, getOrder, appendAttemptedRider } from '../domain/orders.js';
import { startDispatch } from '../domain/dispatch.js';
import { addRiderGeo, removeRiderGeo } from '../redis/geo.js';

export interface SimRider {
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
let speedKmh = 25;
const simulatedIds = new Set<string>();
let tickInProgress = false;

function randomDhaka() {
  return {
    lat: 23.8103 + (Math.random() - 0.5) * 0.12,
    lng: 90.4125 + (Math.random() - 0.5) * 0.12,
  };
}

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = Math.PI / 180;
  const y = Math.sin((lng2 - lng1) * toRad) * Math.cos(lat2 * toRad);
  const x =
    Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
    Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lng2 - lng1) * toRad);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

// In-memory OSRM route cache, keyed by rounded lng,lat -> lng,lat
export const routeCache = new Map<string, [number, number][]>();

function roundCoord(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function routeCacheKey(lat: number, lng: number, tLat: number, tLng: number): string {
  return `${roundCoord(lng)},${roundCoord(lat)}->${roundCoord(tLng)},${roundCoord(tLat)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchRoute(lat: number, lng: number, tLat: number, tLng: number): Promise<[number, number][] | null> {
  const key = routeCacheKey(lat, lng, tLat, tLng);
  const cached = routeCache.get(key);
  if (cached) {
    return cached.map((c) => [c[0], c[1]] as [number, number]);
  }

  const attempt = async (): Promise<[number, number][] | null> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${lng},${lat};${tLng},${tLat}?overview=full&geometries=geojson`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const data = (await res.json()) as { routes?: { geometry?: { coordinates?: [number, number][] } }[] };
      const coords = data.routes?.[0]?.geometry?.coordinates;
      if (!coords || coords.length === 0) return null;
      return coords.map((c) => [c[0], c[1]] as [number, number]);
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  };

  let result = await attempt();
  if (!result) {
    await sleep(600);
    result = await attempt();
  }
  if (result && result.length >= 2) {
    routeCache.set(key, result.map((c) => [c[0], c[1]] as [number, number]));
  }
  return result && result.length >= 2 ? result : null;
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
  r.route = route && route.length >= 2 ? route : straightLine(r.lat, r.lng, tLat, tLng);
  // guarantee at least 2 points
  if (r.route.length < 2) {
    r.route = straightLine(r.lat, r.lng, tLat, tLng);
  }
  r.idx = 0;
}

async function ensureRoamRoute(r: SimRider) {
  if (r.route.length >= 2 && r.idx < r.route.length - 1) return;
  const t = randomDhaka();
  await setRoute(r, t.lat, t.lng);
}

async function handleArrival(r: SimRider) {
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

export async function tick() {
  if (tickInProgress) return;
  tickInProgress = true;
  try {
    const baseMetersPerTick = (speedKmh * 1000) / 3600; // per 1s tick
    for (const r of simRiders.values()) {
      try {
        const rider = await getRider(r.id);
        if (!rider || rider.status === 'OFFLINE') continue;

        const metersPerTick = r.phase === 'ROAM'
          ? Math.max(40, baseMetersPerTick)
          : Math.max(135, baseMetersPerTick);

        if (r.phase === 'ROAM') {
          await ensureRoamRoute(r);
        } else {
          if (r.route.length < 2) {
            const tLat = r.phase === 'TO_PICKUP' ? r.pickupLat : r.dropoffLat;
            const tLng = r.phase === 'TO_PICKUP' ? r.pickupLng : r.dropoffLng;
            await setRoute(r, tLat, tLng);
          }
        }
        if (r.route.length < 2) continue;

        // determine final target for arrival threshold
        let targetLat = r.lat;
        let targetLng = r.lng;
        if (r.phase === 'TO_PICKUP') {
          targetLat = r.pickupLat;
          targetLng = r.pickupLng;
        } else if (r.phase === 'TO_DROPOFF') {
          targetLat = r.dropoffLat;
          targetLng = r.dropoffLng;
        } else if (r.route.length > 0) {
          const last = r.route[r.route.length - 1]!;
          targetLng = last[0];
          targetLat = last[1];
        }

        const oldLat = r.lat;
        const oldLng = r.lng;

        // advance position toward the current (next) waypoint
        if (r.idx >= r.route.length - 1) {
          const last = r.route[r.route.length - 1]!;
          const dist = distanceMeters(r.lat, r.lng, last[1], last[0]);
          if (dist <= 5) {
            r.idx = r.route.length; // signal completion
          } else if (dist === 0) {
            r.idx = r.route.length - 1;
          } else {
            const frac = Math.min(1, metersPerTick / dist);
            r.lat = r.lat + (last[1] - r.lat) * frac;
            r.lng = r.lng + (last[0] - r.lng) * frac;
            if (frac >= 1) r.idx = r.route.length - 1;
          }
        } else {
          const nextIdx = r.idx + 1;
          const next = r.route[nextIdx]!;
          const segDist = distanceMeters(r.lat, r.lng, next[1], next[0]);
          if (segDist <= metersPerTick || segDist === 0) {
            r.lat = next[1];
            r.lng = next[0];
            r.idx = nextIdx;
          } else {
            const frac = metersPerTick / segDist;
            r.lat = r.lat + (next[1] - r.lat) * frac;
            r.lng = r.lng + (next[0] - r.lng) * frac;
          }
        }

        // snap to final target on the last segment, tight threshold
        const distToTarget = distanceMeters(r.lat, r.lng, targetLat, targetLng);
        const atFinalSegment = r.idx >= r.route.length - 1;
        if (r.phase !== 'ROAM' && atFinalSegment && distToTarget <= 15) {
          r.lat = targetLat;
          r.lng = targetLng;
        }

        const heading = (oldLat !== r.lat || oldLng !== r.lng)
          ? bearing(oldLat, oldLng, r.lat, r.lng)
          : 0;
        const status = r.phase === 'ROAM' ? 'ONLINE' : 'ON_DELIVERY';
        await upsertRiderLocation(r.id, r.lat, r.lng, heading, status);

        // arrival handling
        if (r.phase !== 'ROAM') {
          const steppedPastEnd = r.route.length > 0 && r.idx >= r.route.length;
          const atLastWaypoint = r.idx === r.route.length - 1 || r.idx === r.route.length;
          const nearTarget = distanceMeters(r.lat, r.lng, targetLat, targetLng) <= 15;
          if (steppedPastEnd || (atLastWaypoint && nearTarget)) {
            await handleArrival(r);
          }
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('simulator tick rider error', r.id, err);
      }
    }
  } finally {
    tickInProgress = false;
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

export function getSimRider(id: string): SimRider | undefined {
  return simRiders.get(id);
}

export function startSimulator(opts: { acceptRate?: number; speedKmh?: number } = {}) {
  acceptRate = opts.acceptRate ?? acceptRate;
  speedKmh = opts.speedKmh ?? speedKmh;
  if (intervalHandle) return;
  intervalHandle = setInterval(() => {
    void tick().catch((err) => console.error('simulator tick failed', err));
  }, 1000);
}

export const startSimulation = startSimulator;

export function setAcceptRate(rate: number) {
  acceptRate = rate;
}

export function updateSimulationConfig(opts: { acceptRate?: number; speedKmh?: number } = {}) {
  if (opts.acceptRate !== undefined) acceptRate = opts.acceptRate;
  if (opts.speedKmh !== undefined) speedKmh = opts.speedKmh;
  // Intentionally does NOT touch the interval timer.
}

export async function onOrderAccepted(riderId: string, orderId: string) {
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
    // Route is built by tick() to avoid races with async fetchRoute.
  }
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
if (typeof redisSub.subscribe === 'function') redisSub.subscribe(Channels.DISPATCH_OFFER);
if (typeof redisSub.on === 'function') redisSub.on('message', (channel: string, message: string) => {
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

  const timer = setTimeout(async () => {
    pendingTimers.delete(timer);
    const rider = await getRider(riderId).catch(() => null);
    if (!rider || rider.status !== 'ONLINE') return;
    const willAccept = Math.random() < acceptRate;
    if (willAccept) {
      await acceptOrder(orderId, riderId).catch(() => undefined);
      await onOrderAccepted(riderId, orderId);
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
  }, 1500);
  pendingTimers.add(timer);
});