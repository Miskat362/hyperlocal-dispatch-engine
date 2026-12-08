# Hyperlocal Dispatch Engine

Real-time logistics and rider dispatch core built with **TypeScript**, **Fastify**, **Redis (GEO, Lua, Pub/Sub)**, **BullMQ**, **PostgreSQL + PostGIS**, **Socket.IO**, and **MapLibre GL JS**. Features a zero-signup 60fps Dhaka Rider Simulator on MapLibre GL JS with OSRM road routing, 15s offer timeouts, and live state audit logs.

![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-%3E%3D9-F69220?logo=pnpm&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-4.x-000000?logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-GEO%20%2B%20Lua%20%2B%20BullMQ-DC382D?logo=redis&logoColor=white)

![Live Dispatch Control Center](docs/images/demo.png)

## Overview

This repository implements an event-driven hyperlocal dispatch engine paired with a live map control center and a Dhaka rider simulator. It demonstrates sub-millisecond geospatial rider matching, lock-free race protection on concurrent offer acceptance, durable timeout reassignment, and end-to-end state auditing.

### Key Capabilities

- **Sub-Millisecond Radius Matching** — Redis `GEOSEARCH` (`riders:geo`) queries online riders within a 5 km radius on the hot path, while PostgreSQL + PostGIS (`geography(Point,4326)`) persists spatial state and audit history.
- **Race-Free Atomic Offer Acceptance** — A Redis Lua script (`GET` + `DEL` on `order:offer:{id}`) paired with a conditional PostgreSQL `UPDATE ... WHERE state = 'OFFERED'` guarantees exactly one winner under concurrent `acceptOrder` calls.
- **Durable 15 s Timeout & Reassignment** — BullMQ delayed jobs expire unaccepted offers after 15 seconds and cascade to the next nearest unattempted rider (up to 3 attempts before transitioning to `NO_RIDER_FOUND`).
- **Typed State Machine & Live Audit Trail** — A strict transition table (`Record<OrderState, Partial<Record<OrderEvent, OrderState>>>`) persists every transition to `order_events` and broadcasts updates over Socket.IO.
- **Interactive Map & Dhaka Simulator** — MapLibre GL JS + OpenFreeMap vector tiles render rotating rider bike markers, pickup/dropoff pins, OSRM road-following polylines (with 3 s timeout, 600 ms retry, and straight-line fallback), floating KPI cards, 15 s countdown bars, and a live `acceptRate` control.

---

## Architecture

```mermaid
flowchart LR
  Client["Web Control Center<br/>(React · MapLibre · Socket.IO)"] <-->|REST + WebSocket| API["Fastify API<br/>(Routes · State Machine · Simulator)"]
  API <--> Redis["Redis<br/>(GEO · Lua Lock · Pub/Sub · BullMQ)"]
  API <--> PG["PostgreSQL + PostGIS<br/>(riders · orders · order_events)"]
  API -->|3 s timeout + cache| Router["OSRM Public API<br/>(straight-line fallback)"]
```

### Order Lifecycle State Machine

```mermaid
stateDiagram-v2
  [*] --> CREATED: CREATE
  CREATED --> DISPATCHING: DISPATCH
  CREATED --> CANCELLED: CANCEL
  DISPATCHING --> OFFERED: OFFER
  DISPATCHING --> NO_RIDER_FOUND: EXHAUST (no riders / 3 attempts)
  DISPATCHING --> CANCELLED: CANCEL
  OFFERED --> ACCEPTED: ACCEPT (Lua + DB guard)
  OFFERED --> DISPATCHING: DECLINE / TIMEOUT (15 s BullMQ)
  OFFERED --> CANCELLED: CANCEL
  ACCEPTED --> PICKED_UP: PICKUP
  PICKED_UP --> DELIVERED: DELIVER
  DELIVERED --> [*]
  NO_RIDER_FOUND --> [*]
  CANCELLED --> [*]
```

---

## Architecture Decision Records (ADRs)

Key engineering trade-offs are documented in [`docs/adr/`](docs/adr):

- [ADR 001 — Dual Geospatial Storage: Redis GEO (hot path) + Postgres/PostGIS (audit history)](docs/adr/001-dual-geospatial-redis-geo-and-postgis.md)
- [ADR 002 — Atomic Accept via Redis Lua + BullMQ Delayed Jobs (vs DB locks)](docs/adr/002-atomic-redis-lua-vs-db-locks.md)
- [ADR 003 — MapLibre GL JS + OpenFreeMap + Cached OSRM Routing (vs paid map APIs)](docs/adr/003-maplibre-openfreemap-and-osrm-routing.md)

---

## Concurrency Race-Condition Benchmark

`pnpm benchmark:race` runs [`apps/api/tests/load/concurrent-accept.ts`](apps/api/tests/load/concurrent-accept.ts), firing **20 concurrent `acceptOrder` calls** at a single active offer (requires configured `DATABASE_URL` and `REDIS_URL` in `apps/api/.env`).

| Metric | Measured Result |
|---|---|
| Concurrency | 20 parallel `acceptOrder` calls |
| Winners (`accepted`) | 1 |
| Rejected (`not_holder`) | 19 |
| Wall time | ~660 ms |
| Latency min / avg | ~134 ms / ~160 ms |
| Latency p95 / p99 | ~134 ms / ~660 ms |

Atomic Redis Lua execution ensures only the first caller claims and deletes `order:offer:{id}`; all other callers immediately fail with `{ ok: false, reason: 'not_holder' }` without touching Postgres.

---

## Quickstart

### Prerequisites

- **Node.js** `>= 20` and **pnpm** `>= 9` (for local development)
- **PostgreSQL with PostGIS** + **Redis** (or **Docker / Docker Compose**)

### Option A — Full-Stack via Docker Compose (Recommended for Reviewers)

[`docker-compose.yml`](docker-compose.yml) provisions `postgres` (`postgis/postgis:15-3.4`), `redis` (`redis:7-alpine`), `api`, and `web`:

```bash
docker compose up -d --build
```

Once healthy, open **`http://localhost:5173`** in your browser (API runs on `http://localhost:3000`). Database extensions, enums, tables, and the GiST index in [`apps/api/drizzle/0001_init.sql`](apps/api/drizzle/0001_init.sql) are applied automatically on API startup.

### Option B — Local Development (Cloud Managed DB/Redis or Docker Infra)

1. **Configure environment variables:**

   ```bash
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env
   ```

   Edit `apps/api/.env` with your `DATABASE_URL` (PostGIS-enabled Postgres, e.g. Neon) and `REDIS_URL` (Redis Cloud / Upstash / local). To run only Postgres and Redis locally via Docker instead of cloud instances:

   ```bash
   docker compose up -d postgres redis
   ```

2. **Install dependencies and build `@logistics/shared`:**

   ```bash
   pnpm install
   pnpm --filter @logistics/shared build
   ```

3. **Start the API and web dev servers** (in separate terminals):

   ```bash
   pnpm dev:api
   pnpm dev:web
   ```

4. **Try the live control center:**
   - Open `http://localhost:5173`.
   - Click **Spawn 10 Riders (Dhaka)** in the header (or configure count & accept rate in the **Simulator** panel).
   - Select Dhaka hotspots or click the map to set pickup/dropoff coordinates, then click **Create Order** to watch the offer countdown, route polyline, rider movement, and live audit log.

---

## Environment Variables

| File | Variable | Default / Example | Description |
|---|---|---|---|
| `apps/api/.env` | `DATABASE_URL` | `postgres://postgres:postgres@localhost:5432/logistics` | PostgreSQL + PostGIS connection string (TLS supported) |
| `apps/api/.env` | `REDIS_URL` | `redis://localhost:6379` | Redis connection string (`redis://` or `rediss://`) |
| `apps/api/.env` | `PORT` | `3000` | Fastify HTTP and Socket.IO port |
| `apps/web/.env` | `VITE_API_URL` | `http://localhost:3000` | Base URL for REST and WebSocket connections |

---

## API & Real-Time Events

### REST Endpoints

| Method & Path | Description |
|---|---|
| `POST /orders` | Create an order and start sequential dispatch |
| `GET /orders/:id` | Fetch order details and current state |
| `POST /orders/:id/accept` | Attempt atomic offer acceptance (`{ riderId }`) |
| `POST /orders/:id/decline` | Decline active offer (`{ riderId }`) and trigger reassignment |
| `GET /riders` | List active (`ONLINE` / `ON_DELIVERY`) riders |
| `POST /riders` | Create a rider (`{ name, lat, lng }`) |
| `PATCH /riders/:id/location` | Update rider coordinates in PostGIS and publish location |
| `POST /riders/:id/status` | Set rider status (`OFFLINE` \| `ONLINE` \| `ON_DELIVERY`) and sync Redis GEO |
| `POST /simulate/spawn` | Reset and spawn simulated Dhaka riders (`{ count }`) |
| `POST /simulate/start` | Start simulator with `{ count, acceptRate }` |
| `POST /simulate/stop` | Stop the simulator loop |
| `POST /simulate/accept-rate` | Update simulated rider `acceptRate` (`0`–`1`) live |
| `GET /route` | Fetch cached OSRM road route (`?lat=&lng=&tLat=&tLng=`) |

### Socket.IO Events

- **Server → Client**:
  - `rider:location` (and `RIDER_LOCATION_UPDATED` alias) — live `{ riderId, lat, lng, heading, status, timestamp }`
  - `order:state_changed` — `{ orderId, state, riderId, updatedAt }`
  - `order:event` — persisted `order_events` audit entry
  - `dispatch:offer` — active offer payload with `expiresAt` timestamp
- **Client → Server**:
  - `join:order` — subscribe socket to `order:{orderId}` room

---

## Scripts & Testing

| Command | Description |
|---|---|
| `pnpm build` | Type-check and build `@logistics/shared`, `@logistics/api`, and `@logistics/web` |
| `pnpm test` | Run workspace test suites (`19` Vitest tests across 6 files in `@logistics/api`) |
| `pnpm dev:api` | Start the Fastify API + BullMQ worker + simulator in dev mode |
| `pnpm dev:web` | Start the Vite + React frontend on `http://localhost:5173` |
| `pnpm benchmark:race` | Run the 20-way concurrent `acceptOrder` race-condition benchmark |

---

## Project Structure

```text
.
├── apps/
│   ├── api/
│   │   ├── drizzle/                 # SQL migrations (PostGIS, enums, tables, GiST index)
│   │   ├── src/
│   │   │   ├── db/                  # Drizzle client, schema, migration runner
│   │   │   ├── domain/              # State machine, orders, riders, dispatch orchestrator + tests
│   │   │   ├── queues/              # BullMQ timeout queue & Lua atomic accept script
│   │   │   ├── realtime/            # Socket.IO gateway bridging Redis Pub/Sub
│   │   │   ├── redis/               # Redis client, GEO radius helpers, Pub/Sub + tests
│   │   │   ├── routes/              # Fastify REST endpoints (orders, riders, simulate)
│   │   │   ├── simulator/           # Dhaka rider movement & OSRM route cache + tests
│   │   │   └── index.ts             # Fastify bootstrap
│   │   ├── tests/load/              # Concurrency race-condition benchmark
│   │   └── Dockerfile
│   └── web/
│       ├── src/
│       │   ├── components/          # MapView, OrderForm, ActiveOrdersCard, KpiBar, AuditLog, SimulatorPanel
│       │   ├── lib/                 # REST & Socket.IO clients
│       │   └── state/               # Zustand store
│       └── Dockerfile
├── packages/
│   └── shared/src/                  # Shared TypeScript types, Socket events, Zod schemas
├── docs/
│   ├── adr/                         # Architecture Decision Records (001–003)
│   └── images/                      # Control center screenshot
└── docker-compose.yml               # Postgres+PostGIS, Redis, API, and Web stack
```
