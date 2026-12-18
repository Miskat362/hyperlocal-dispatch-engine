# Real-Time Logistics & Rider Dispatch Engine
n![Live Dispatch Control Center](docs/images/demo.png)


A TypeScript fullstack dispatch core: **Redis GEO** radius matching, **atomic accept via Redis Lua**, **BullMQ** 15 s timeout/reassignment, **PostGIS** persistence, **Socket.io** live tracking, **MapLibre** map, a **Dhaka rider simulator** with OSRM road routing, and a live audit log.

> Portfolio showcase of geospatial indexing + event-driven architecture.

## Live demo highlights

- **Dhaka Rider Simulator** — spawn 10 riders, watch them roam, accept offers, and drive along OSRM road routes (straight-line fallback) to pickup/dropoff.
- **Live audit log** — every state transition streamed to the UI panel in real time.
- **Floating KPI bar + active orders card** with 15 s countdown and rider markers with status rings.

## Architecture

```mermaid
flowchart LR
  Client["Client\n(MapLibre + Socket.io)"] <-->|WebSocket| API["Fastify API\n(REST + Socket.io)"]
  API <--> Redis["Redis\nGEO · Lua lock · Pub/Sub · BullMQ"]
  API <--> PG["Postgres + PostGIS\n(riders, orders, order_events)"]
  API -->|OSRM / fallback| Router["OSRM routing"]
```

## Key engineering challenges & trade-offs

- [ADR 001 — Dual geospatial storage (Redis GEO + PostGIS)](docs/adr/001-dual-geospatial-redis-geo-and-postgis.md)
- [ADR 002 — Atomic accept via Redis Lua + BullMQ (vs DB locks)](docs/adr/002-atomic-redis-lua-vs-db-locks.md)
- [ADR 003 — MapLibre + OpenFreeMap + cached OSRM (vs paid map APIs)](docs/adr/003-maplibre-openfreemap-and-osrm-routing.md)

## Verified race-condition & latency benchmark

`pnpm benchmark:race` fires 20 concurrent `acceptOrder` calls at one offer. Result (verified against configured Redis/Postgres):

| Metric | Value |
|---|---|
| Concurrency | 20 |
| Winners (accepted) | 1 |
| Rejected | 19 |
| Wall time | ~660 ms |
| Latency min / avg | ~134 ms / ~160 ms |
| Latency p95 / p99 | ~134 ms / ~660 ms |

Atomic Redis Lua guarantees exactly one winner; losers receive `not_holder`.

## Quickstart

### Option A — Cloud DB/Redis (recommended for dev)

1. Copy `apps/api/.env.example` → `apps/api/.env` and set `DATABASE_URL`, `REDIS_URL`.
2. Copy `apps/web/.env.example` → `apps/web/.env`.
3. Install: `pnpm install`
4. Build shared: `pnpm --filter @logistics/shared build`
5. Run API: `pnpm dev:api`
6. Run web: `pnpm dev:web`
7. Open the web app, spawn riders, create an order.

### Option B — Docker Compose (reviewers)

```bash
docker compose up -d
```

Then set `DATABASE_URL=postgres://postgres:postgres@localhost:5432/logistics` and `REDIS_URL=redis://localhost:6379` in `apps/api/.env`, and run steps 3–7 above. Migrations run automatically on API start.

## Project structure

```
apps/
  api/        Fastify API, domain, Redis, queues, simulator
  web/        Vite + React + MapLibre frontend
packages/
  shared/     Shared types, events, schemas
docs/
  adr/        Architecture decision records
tests/        (api) load benchmarks
```

## Scripts

- `pnpm build` — build all workspaces
- `pnpm test` — run all tests
- `pnpm benchmark:race` — concurrency race-condition proof
- `pnpm dev:api` / `pnpm dev:web` — dev servers

## Stack

- Backend: Fastify + Socket.io, Drizzle ORM, Postgres+PostGIS, Redis (GEO/PubSub/BullMQ)
- Frontend: Vite + React + Tailwind + MapLibre GL JS (OpenFreeMap tiles)
- Monorepo: pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`)