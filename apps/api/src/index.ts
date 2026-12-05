import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { runMigrations } from './db/migrate.js';
import { initGateway } from './realtime/gateway.js';
import { startDispatchWorker } from './domain/dispatch.js';

const port = Number(process.env.PORT ?? 3000);

async function main(): Promise<void> {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });

  try {
    await runMigrations();
  } catch (err) {
    app.log.warn({ err }, 'migration failed (continuing)');
  }

  initGateway(app);
  const { ordersRoutes } = await import('./routes/orders.js');
  const { ridersRoutes } = await import('./routes/riders.js');
  const { simulateRoutes } = await import('./routes/simulate.js');
  await app.register(ordersRoutes);
  await app.register(ridersRoutes);
  await app.register(simulateRoutes);
  startDispatchWorker();

  await app.listen({ port, host: '0.0.0.0' });
  console.log(`Logistics API listening on ${port}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
