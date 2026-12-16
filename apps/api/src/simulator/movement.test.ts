import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../redis/client.js', () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(async () => undefined),
    sadd: vi.fn(async () => undefined),
    zrange: vi.fn(async () => []),
    smembers: vi.fn(async () => []),
    eval: vi.fn(),
    duplicate: vi.fn(() => ({ duplicate: vi.fn() })),
  },
  redisSub: { subscribe: vi.fn(), on: vi.fn() },
}));

vi.mock('../redis/geo.js', () => ({
  nearbyRiders: vi.fn(async () => []),
  removeRiderGeo: vi.fn(async () => undefined),
  addRiderGeo: vi.fn(async () => undefined),
}));

vi.mock('../redis/pubsub.js', () => ({
  publish: vi.fn(),
  Channels: {
    ORDER_STATE_CHANGED: 'order:state_changed',
    ORDER_EVENT: 'order:event',
    DISPATCH_OFFER: 'dispatch:offer',
    RIDER_LOCATION: 'rider:location',
  },
}));

vi.mock('../db/client.js', () => ({
  db: {},
  sqlClient: {},
}));

vi.mock('../domain/riders.js', () => ({
  getRider: vi.fn(),
  setRiderStatus: vi.fn(async () => undefined),
  upsertRiderLocation: vi.fn(async () => undefined),
  createRider: vi.fn(),
}));

vi.mock('../domain/orders.js', () => ({
  getOrder: vi.fn(),
  updateOrderState: vi.fn(),
  appendAttemptedRider: vi.fn(),
  recordOrderEvent: vi.fn(),
}));

vi.mock('../domain/dispatch.js', () => ({
  acceptOrder: vi.fn(async () => ({ ok: true })),
  startDispatch: vi.fn(async () => undefined),
}));

import { redis } from '../redis/client.js';
import { getRider, setRiderStatus, upsertRiderLocation } from '../domain/riders.js';
import { getOrder, updateOrderState } from '../domain/orders.js';
import {
  registerSimulatedRider,
  getSimRider,
  tick,
  updateSimulationConfig,
  onOrderAccepted,
  resetSimulatedRiders,
} from './movement.js';

describe('simulator movement', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // network fails -> fetchRoute returns null -> straightLine fallback (deterministic)
    (global as any).fetch = vi.fn().mockRejectedValue(new Error('no network'));
    (getRider as ReturnType<typeof vi.fn>).mockImplementation(async (id: string) => ({
      id,
      status: 'ONLINE',
      lat: 0,
      lng: 0,
    }));
    (upsertRiderLocation as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (setRiderStatus as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (getOrder as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'o1',
      pickupLat: 23.815,
      pickupLng: 90.415,
      dropoffLat: 23.82,
      dropoffLng: 90.42,
    });
    (updateOrderState as ReturnType<typeof vi.fn>).mockResolvedValue({ state: 'OK' });
    (redis.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await resetSimulatedRiders();
  });

  afterEach(async () => {
    await resetSimulatedRiders();
  });

  it('moves across ticks while IDLE', async () => {
    registerSimulatedRider('r1', 23.8, 90.4);
    const before = getSimRider('r1')!;
    const startLat = before.lat;
    const startLng = before.lng;
    await tick();
    const after = getSimRider('r1')!;
    expect(after.lat !== startLat || after.lng !== startLng).toBe(true);
  });

  it('switches to TO_PICKUP on accept and advances until PICKED_UP', async () => {
    updateSimulationConfig({ speedKmh: 1000 });
    registerSimulatedRider('r1', 23.8, 90.4);
    await onOrderAccepted('r1', 'o1');
    expect(getSimRider('r1')!.phase).toBe('TO_PICKUP');

    let moved = false;
    for (let i = 0; i < 100 && getSimRider('r1')!.phase === 'TO_PICKUP'; i++) {
      const bLat = getSimRider('r1')!.lat;
      const bLng = getSimRider('r1')!.lng;
      await tick();
      const after = getSimRider('r1')!;
      if (bLat !== after.lat || bLng !== after.lng) moved = true;
    }
    expect(moved).toBe(true);
    expect(getSimRider('r1')!.phase).toBe('TO_DROPOFF');
    expect(updateOrderState).toHaveBeenCalledWith('o1', 'PICKUP', 'r1');
  });

  it('advances along TO_DROPOFF until DELIVERED and IDLE even with mid-trip config update', async () => {
    updateSimulationConfig({ speedKmh: 1000 });
    registerSimulatedRider('r1', 23.8, 90.4);
    await onOrderAccepted('r1', 'o1');
    // drain pickup
    for (let i = 0; i < 100 && getSimRider('r1')!.phase === 'TO_PICKUP'; i++) await tick();
    expect(getSimRider('r1')!.phase).toBe('TO_DROPOFF');

    // mid-trip config update must not stop movement
    updateSimulationConfig({ acceptRate: 0.25 });

    let moved = false;
    for (let i = 0; i < 100 && getSimRider('r1')!.phase === 'TO_DROPOFF'; i++) {
      const bLat = getSimRider('r1')!.lat;
      const bLng = getSimRider('r1')!.lng;
      await tick();
      const after = getSimRider('r1')!;
      if (bLat !== after.lat || bLng !== after.lng) moved = true;
    }
    expect(moved).toBe(true);
    expect(getSimRider('r1')!.phase).toBe('ROAM');
    expect(setRiderStatus).toHaveBeenCalledWith('r1', 'ONLINE');
  });
});