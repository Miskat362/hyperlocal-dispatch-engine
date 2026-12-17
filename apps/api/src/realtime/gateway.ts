import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import { redisSub } from '../redis/client.js';
import { Channels } from '../redis/pubsub.js';

let io: Server | null = null;

export function initGateway(fastify: FastifyInstance): Server {
  io = new Server(fastify.server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    socket.on('join:order', (orderId: string) => {
      if (typeof orderId === 'string') socket.join(`order:${orderId}`);
    });
  });

  const channels = [
    Channels.RIDER_LOCATION,
    Channels.ORDER_STATE_CHANGED,
    Channels.ORDER_EVENT,
    Channels.DISPATCH_OFFER,
  ];
  for (const ch of channels) {
    void redisSub.subscribe(ch);
  }
  redisSub.on('message', (channel: string, message: string) => {
    let payload: unknown = message;
    try {
      payload = JSON.parse(message);
    } catch {
      // keep raw
    }
    io?.emit(channel, payload);
    // Alias for clients/tests expecting the updated event name.
    if (channel === Channels.RIDER_LOCATION) {
      io?.emit('RIDER_LOCATION_UPDATED', payload);
    }
  });

  return io;
}

export function getIO(): Server {
  if (!io) throw new Error('gateway not initialized');
  return io;
}
