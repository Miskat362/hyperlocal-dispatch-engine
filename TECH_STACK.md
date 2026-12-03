# Tech Stack

## Project Type
Fullstack web app — real-time logistics & rider dispatch engine (portfolio showcase of geospatial indexing + event-driven architecture).

## Languages & Frameworks
- TypeScript (strict) end-to-end
- Backend: Fastify + Socket.io (modular service-repository pattern)
- Frontend: Vite + React + Tailwind CSS
- Map: MapLibre GL JS + OpenFreeMap (vector tiles, zero API keys); OSRM public demo API for road routing with straight-line fallback

## Database, Auth & APIs
- PostgreSQL + PostGIS (Neon.tech free tier for dev; docker-compose for reviewers)
- ORM: Drizzle ORM + drizzle-kit migrations (raw PostGIS where needed)
- Redis (Redis Cloud free tier for dev): GEO (hot-path radius lookup), Pub/Sub (live events), BullMQ (queues + delayed jobs)
- Auth: Zero-friction ephemeral sessions (localStorage session ID + instant role/rider switching); Rider/Order records remain fully production-grade in Postgres
- Real-time transport: Socket.io WebSockets
- Routing: OSRM public demo API (straight-line fallback)

## UI / Styling
- Tailwind CSS, MapLibre GL JS, collapsible "System Events / Audit Log" panel

## Strict Coding Conventions
- ESLint + Prettier, 2-space indent, no `any`, conventional commits
- Hand-rolled typed state machine: `Record<OrderState, Partial<Record<OrderEvent, OrderState>>>`
- Atomic accept via Redis Lua script; BullMQ delayed jobs for 15s acceptance timeout + reassignment
- Monorepo: pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- .env-based config (DATABASE_URL, REDIS_URL) with TLS support for managed cloud DB/Redis; docker-compose.yml kept for reviewers

## Key Architecture Decisions
- Dispatch: sequential offer, 15s acceptance window, max 3 reassignments → NO_RIDER_FOUND/CANCELLED
- Geospatial: Redis GEO (hot path) + PostGIS (persistence/audit/history)
- Simulator: "Simulate Riders in Dhaka" mode with configurable accept/decline behavior (2-4s accept, occasional decline/timeout)
- Audit: `order_events` table in Postgres, streamed via Socket.io to UI panel
