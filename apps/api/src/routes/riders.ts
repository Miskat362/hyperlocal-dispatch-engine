import type { FastifyInstance } from 'fastify';
import { riderLocationSchema } from '@logistics/shared';
import { createRider, getRider, setRiderStatus, upsertRiderLocation, listActiveRiders } from '../domain/riders.js';

export async function ridersRoutes(app: FastifyInstance): Promise<void> {
  app.get('/riders', async () => {
    return listActiveRiders();
  });
  app.post('/riders', async (req, reply) => {
    const body = (req.body ?? {}) as { name?: string; lat?: number; lng?: number };
    const name = body.name ?? 'Rider';
    const rider = await createRider(name, body.lat ?? 0, body.lng ?? 0);
    return rider;
  });

  app.patch('/riders/:id/location', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = riderLocationSchema.safeParse({ riderId: id, ...(req.body as object) });
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    await upsertRiderLocation(parsed.data.riderId, parsed.data.lat, parsed.data.lng);
    return { ok: true };
  });

  app.post('/riders/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { status?: string };
    const status = body.status as 'OFFLINE' | 'ONLINE' | 'ON_DELIVERY';
    if (!status) return reply.status(400).send({ error: 'status required' });
    await setRiderStatus(id, status);
    // manage geo
    const rider = await getRider(id);
    if (rider) {
      const { addRiderGeo, removeRiderGeo } = await import('../redis/geo.js');
      if (status === 'ONLINE') await addRiderGeo(id, rider.lng, rider.lat);
      else await removeRiderGeo(id);
    }
    return { ok: true };
  });
}
