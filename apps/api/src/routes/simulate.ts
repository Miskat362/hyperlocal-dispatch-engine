import type { FastifyInstance } from 'fastify';
import { spawnSimulatorSchema, updateSimulatorSchema } from '@logistics/shared';
import { createRider } from '../domain/riders.js';
import { addRiderGeo } from '../redis/geo.js';
import { setRiderStatus } from '../domain/riders.js';
import {
  registerSimulatedRider,
  startSimulator,
  stopSimulator,
  resetSimulatedRiders,
  fetchRoute,
  updateSimulationConfig,
} from '../simulator/movement.js';

const DHAKA_LAT = 23.8103;
const DHAKA_LNG = 90.4125;

export async function simulateRoutes(app: FastifyInstance): Promise<void> {
  app.post('/simulate/spawn', async (req, reply) => {
    const parsed = spawnSimulatorSchema.safeParse(req.body ?? {});
    const count = parsed.success ? parsed.data.count : 10;
    await resetSimulatedRiders();
    const riders = [];
    for (let i = 0; i < count; i++) {
      const lat = DHAKA_LAT + (Math.random() - 0.5) * 0.1;
      const lng = DHAKA_LNG + (Math.random() - 0.5) * 0.1;
      const rider = await createRider(`sim-${Date.now()}-${i}`, lat, lng);
      await setRiderStatus(rider.id, 'ONLINE');
      await addRiderGeo(rider.id, lng, lat);
      registerSimulatedRider(rider.id, lat, lng);
      riders.push({ ...rider, status: 'ONLINE' });
    }
    startSimulator({ acceptRate: 0.7 });
    return { spawned: riders.length, riders };
  });

  app.post('/simulate/start', async (req, reply) => {
    const parsed = spawnSimulatorSchema.safeParse(req.body ?? {});
    const count = parsed.success ? parsed.data.count : 10;
    const acceptRate = parsed.success ? parsed.data.acceptRate : 0.7;
    await resetSimulatedRiders();
    const riders = [];
    for (let i = 0; i < count; i++) {
      const lat = DHAKA_LAT + (Math.random() - 0.5) * 0.1;
      const lng = DHAKA_LNG + (Math.random() - 0.5) * 0.1;
      const rider = await createRider(`sim-${Date.now()}-${i}`, lat, lng);
      await setRiderStatus(rider.id, 'ONLINE');
      await addRiderGeo(rider.id, lng, lat);
      registerSimulatedRider(rider.id, lat, lng);
      riders.push({ ...rider, status: 'ONLINE' });
    }
    startSimulator({ acceptRate });
    return { started: true, count: riders.length, riders };
  });

  app.post('/simulate/stop', async () => {
    stopSimulator();
    return { stopped: true };
  });

  app.post('/simulate/accept-rate', async (req, reply) => {
    const parsed = updateSimulatorSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'invalid acceptRate' });
    }
    updateSimulationConfig({ acceptRate: parsed.data.acceptRate });
    return { ok: true, acceptRate: parsed.data.acceptRate };
  });

  app.get('/route', async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    const tLat = Number(q.tLat);
    const tLng = Number(q.tLng);
    if (![lat, lng, tLat, tLng].every((v) => Number.isFinite(v))) {
      return reply.status(400).send({ error: 'invalid coordinates' });
    }
    const route = await fetchRoute(lat, lng, tLat, tLng);
    return { route };
  });
}
