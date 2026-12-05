import type { FastifyInstance } from 'fastify';
import { spawnSimulatorSchema } from '@logistics/shared';
import { createRider } from '../domain/riders.js';
import { addRiderGeo, removeRiderGeo } from '../redis/geo.js';
import { setRiderStatus } from '../domain/riders.js';

const DHAKA_LAT = 23.8103;
const DHAKA_LNG = 90.4125;

export async function simulateRoutes(app: FastifyInstance): Promise<void> {
  app.post('/simulate/spawn', async (req, reply) => {
    const parsed = spawnSimulatorSchema.safeParse(req.body ?? {});
    const count = parsed.success ? parsed.data.count : 10;
    const riders = [];
    for (let i = 0; i < count; i++) {
      const lat = DHAKA_LAT + (Math.random() - 0.5) * 0.1;
      const lng = DHAKA_LNG + (Math.random() - 0.5) * 0.1;
      const rider = await createRider(`sim-${i + 1}`, lat, lng);
      await setRiderStatus(rider.id, 'ONLINE');
      await addRiderGeo(rider.id, lng, lat);
      riders.push({ ...rider, status: 'ONLINE' });
    }
    return { spawned: riders.length, riders };
  });
}
