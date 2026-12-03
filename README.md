# Real-Time Logistics & Rider Dispatch Engine

TypeScript fullstack dispatch core: Redis GEO radius lookup, atomic accept via Redis Lua, BullMQ 15s timeout/reassignment, PostGIS persistence, Socket.io live tracking, MapLibre map, Dhaka rider simulator, live audit log.

## Stack
- Backend: Fastify + Socket.io, Drizzle ORM, Postgres+PostGIS, Redis (GEO/PubSub/BullMQ)
- Frontend: Vite + React + Tailwind + MapLibre GL JS (OpenFreeMap tiles)
- Monorepo: pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`)

## Dev setup (cloud DB/Redis)
1. Copy `apps/api/.env.example` to `apps/api/.env` and set `DATABASE_URL`, `REDIS_URL`.
2. Copy `apps/web/.env.example` to `apps/web/.env`.
3. Install: `pnpm install`
4. Build shared: `pnpm --filter @logistics/shared build`
5. Run API: `pnpm dev:api`
6. Run web: `pnpm dev:web`

## Docker (reviewers)
`docker compose up -d` then set `DATABASE_URL=postgres://postgres:postgres@localhost:5432/logistics`, `REDIS_URL=redis://localhost:6379`.

## Demo walkthrough
1. Open web app, click "Spawn 10 Riders (Dhaka)" or use Simulator panel Start.
2. Create an order (pickup/dropoff coords).
3. Watch dispatch offer → accept/timeout → reassignment in audit log and map.
4. Riders move along OSRM routes (straight-line fallback).

## Architecture
- State machine: `apps/api/src/domain/state-machine.ts` (typed transition table).
- Atomic accept: `apps/api/src/queues/lua/accept.lua` + `domain/dispatch.ts`.
- GEO: `apps/api/src/redis/geo.ts`; PostGIS schema in `apps/api/src/db/schema.ts`.
