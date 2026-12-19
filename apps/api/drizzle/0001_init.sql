CREATE EXTENSION IF NOT EXISTS postgis;

DO $$ BEGIN
  CREATE TYPE rider_status AS ENUM ('OFFLINE','ONLINE','ON_DELIVERY');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE order_state AS ENUM ('CREATED','DISPATCHING','OFFERED','ACCEPTED','PICKED_UP','DELIVERED','NO_RIDER_FOUND','CANCELLED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE order_event AS ENUM ('CREATE','DISPATCH','OFFER','ACCEPT','PICKUP','DELIVER','DECLINE','TIMEOUT','EXHAUST','CANCEL');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- add new enum values for existing databases
ALTER TYPE order_state ADD VALUE IF NOT EXISTS 'PICKED_UP';
ALTER TYPE order_state ADD VALUE IF NOT EXISTS 'DELIVERED';
ALTER TYPE order_event ADD VALUE IF NOT EXISTS 'PICKUP';
ALTER TYPE order_event ADD VALUE IF NOT EXISTS 'DELIVER';

CREATE TABLE IF NOT EXISTS riders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  status rider_status NOT NULL DEFAULT 'OFFLINE',
  lat double precision NOT NULL DEFAULT 0,
  lng double precision NOT NULL DEFAULT 0,
  location geography(Point,4326),
  last_seen timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text NOT NULL,
  pickup_lat double precision NOT NULL,
  pickup_lng double precision NOT NULL,
  dropoff_lat double precision NOT NULL,
  dropoff_lng double precision NOT NULL,
  state order_state NOT NULL DEFAULT 'CREATED',
  rider_id uuid REFERENCES riders(id),
  attempted_rider_ids text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  from_state order_state,
  to_state order_state NOT NULL,
  event order_event NOT NULL,
  rider_id uuid REFERENCES riders(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS riders_location_gist ON riders USING GIST (location);
