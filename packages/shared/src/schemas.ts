import { z } from 'zod';

export const createOrderSchema = z.object({
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
  customerId: z.string().min(1),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const riderLocationSchema = z.object({
  riderId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export type RiderLocationInput = z.infer<typeof riderLocationSchema>;

export const acceptOrderSchema = z.object({
  orderId: z.string().min(1),
  riderId: z.string().min(1),
});

export type AcceptOrderInput = z.infer<typeof acceptOrderSchema>;

export const spawnSimulatorSchema = z.object({
  count: z.number().int().min(1).max(50).default(10),
  acceptRate: z.number().min(0).max(1).default(0.7),
  speedKmh: z.number().min(1).max(60).default(25),
});

export const updateSimulatorSchema = z.object({
  acceptRate: z.number().min(0).max(1),
});

export type UpdateSimulatorInput = z.infer<typeof updateSimulatorSchema>;
