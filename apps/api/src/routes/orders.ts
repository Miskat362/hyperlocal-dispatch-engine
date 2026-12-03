import type { FastifyInstance } from 'fastify';
import { createOrderSchema, acceptOrderSchema } from '@logistics/shared';
import { createOrder, getOrder, updateOrderState, appendAttemptedRider } from '../domain/orders.js';
import { acceptOrder, startDispatch } from '../domain/dispatch.js';
import { redis } from '../redis/client.js';

export async function ordersRoutes(app: FastifyInstance): Promise<void> {
  app.post('/orders', async (req, reply) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const order = await createOrder(parsed.data);
    void startDispatch(order.id);
    return order;
  });

  app.get('/orders/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const order = await getOrder(id);
    if (!order) return reply.status(404).send({ error: 'not found' });
    return order;
  });

  app.post('/orders/:id/accept', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { riderId?: string };
    const parsed = acceptOrderSchema.safeParse({ orderId: id, riderId: body.riderId });
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const res = await acceptOrder(parsed.data.orderId, parsed.data.riderId);
    return res;
  });

  app.post('/orders/:id/decline', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { riderId?: string };
    const riderId = body.riderId;
    if (!riderId) return reply.status(400).send({ error: 'riderId required' });
    const holder = await redis.get(`order:offer:${id}`);
    if (holder === riderId) {
      await redis.del(`order:offer:${id}`);
    }
    await updateOrderState(id, 'DECLINE');
    await appendAttemptedRider(id, riderId);
    const order = await getOrder(id);
    if (order && order.attemptedRiderIds.length < 3) {
      void startDispatch(id);
    } else {
      await updateOrderState(id, 'EXHAUST');
    }
    return { ok: true };
  });
}
