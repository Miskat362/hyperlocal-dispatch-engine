import { customType, pgEnum, pgTable, uuid, text, doublePrecision, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const riderStatusEnum = pgEnum('rider_status', ['OFFLINE', 'ONLINE', 'ON_DELIVERY']);
export const orderStateEnum = pgEnum('order_state', [
  'CREATED',
  'DISPATCHING',
  'OFFERED',
  'ACCEPTED',
  'PICKED_UP',
  'DELIVERED',
  'NO_RIDER_FOUND',
  'CANCELLED',
]);
export const orderEventEnum = pgEnum('order_event', [
  'CREATE',
  'DISPATCH',
  'OFFER',
  'ACCEPT',
  'PICKUP',
  'DELIVER',
  'DECLINE',
  'TIMEOUT',
  'EXHAUST',
  'CANCEL',
]);

const geographyPoint = customType<{ data: string }>({
  dataType() {
    return 'geography(Point,4326)';
  },
});

export const riders = pgTable('riders', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  status: riderStatusEnum('status').notNull().default('OFFLINE'),
  lat: doublePrecision('lat').notNull().default(0),
  lng: doublePrecision('lng').notNull().default(0),
  location: geographyPoint('location'),
  lastSeen: timestamp('last_seen', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: text('customer_id').notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  dropoffLat: doublePrecision('dropoff_lat').notNull(),
  dropoffLng: doublePrecision('dropoff_lng').notNull(),
  state: orderStateEnum('state').notNull().default('CREATED'),
  riderId: uuid('rider_id').references(() => riders.id),
  attemptedRiderIds: text('attempted_rider_ids')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orderEvents = pgTable('order_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id),
  fromState: orderStateEnum('from_state'),
  toState: orderStateEnum('to_state').notNull(),
  event: orderEventEnum('event').notNull(),
  riderId: uuid('rider_id').references(() => riders.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
