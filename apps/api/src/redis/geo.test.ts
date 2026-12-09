import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./client.js', () => ({
  redis: {
    geoadd: vi.fn(),
    zrem: vi.fn(),
    geosearch: vi.fn(),
  },
  redisSub: {},
}));

import { nearbyRiders, addRiderGeo, removeRiderGeo } from './geo.js';
import { redis } from './client.js';

describe('redis geo', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns riders within radius', async () => {
    (redis.geosearch as ReturnType<typeof vi.fn>).mockResolvedValue(['r1', 'r2']);
    const res = await nearbyRiders(90.4, 23.8, 5);
    expect(res).toEqual(['r1', 'r2']);
  });

  it('returns empty array when none', async () => {
    (redis.geosearch as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    const res = await nearbyRiders(90.4, 23.8, 5);
    expect(res).toEqual([]);
  });

  it('calls geoadd and zrem', async () => {
    await addRiderGeo('r1', 90.4, 23.8);
    expect(redis.geoadd).toHaveBeenCalled();
    await removeRiderGeo('r1');
    expect(redis.zrem).toHaveBeenCalled();
  });
});
