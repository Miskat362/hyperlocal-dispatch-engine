import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../redis/client.js', () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    eval: vi.fn(),
    duplicate: vi.fn(() => ({ duplicate: vi.fn() })),
  },
  redisSub: {},
}));

vi.mock('../redis/geo.js', () => ({
  nearbyRiders: vi.fn(),
  removeRiderGeo: vi.fn(),
  addRiderGeo: vi.fn(),
}));

vi.mock('../redis/pubsub.js', () => ({
  publish: vi.fn(),
  Channels: { ORDER_STATE_CHANGED: 'order:state_changed', ORDER_EVENT: 'order:event', DISPATCH_OFFER: 'dispatch:offer', RIDER_LOCATION: 'rider:location' },
}));

vi.mock('../db/client.js', () => ({
  db: {
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn(() => ({ returning: vi.fn(() => []) })) })) })),
  },
  sqlClient: {},
}));

vi.mock('./orders.js', () => ({
  getOrder: vi.fn(),
  updateOrderState: vi.fn(),
  recordOrderEvent: vi.fn(),
  appendAttemptedRider: vi.fn(),
}));

vi.mock('./riders.js', () => ({
  setRiderStatus: vi.fn(),
  removeRiderGeo: vi.fn(),
}));

vi.mock('../queues/dispatch-queue.js', () => ({
  enqueueTimeout: vi.fn(async () => 'job1'),
  cancelTimeout: vi.fn(async () => undefined),
  dispatchQueue: { add: vi.fn() },
}));

import { redis } from '../redis/client.js';
import { nearbyRiders } from '../redis/geo.js';
import { getOrder, updateOrderState } from './orders.js';
import { acceptOrder, startDispatch } from './dispatch.js';

describe('dispatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('acceptOrder returns not_holder when lua returns 0', async () => {
    (redis.eval as ReturnType<typeof vi.fn>).mockResolvedValue(0);
    const res = await acceptOrder('o1', 'r1');
    expect(res).toEqual({ ok: false, reason: 'not_holder' });
  });

  it('acceptOrder returns stale when db update affects 0 rows', async () => {
    (redis.eval as ReturnType<typeof vi.fn>).mockResolvedValue(1);
    const res = await acceptOrder('o1', 'r1');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('stale');
  });

  it('startDispatch with no riders calls EXHAUST', async () => {
    (getOrder as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'o1',
      state: 'DISPATCHING',
      attemptedRiderIds: [],
      pickupLat: 23.8,
      pickupLng: 90.4,
      customerId: 'c',
      dropoffLat: 23.8,
      dropoffLng: 90.4,
      riderId: null,
      createdAt: '',
      updatedAt: '',
    });
    (nearbyRiders as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (updateOrderState as ReturnType<typeof vi.fn>).mockResolvedValue({ state: 'NO_RIDER_FOUND' });
    await startDispatch('o1');
    expect(updateOrderState).toHaveBeenCalledWith('o1', 'EXHAUST');
  });
});
