# Progress

## Current Project Phase
Planning — architecture agreed, implementation not yet started

## Agreed Architecture (Summary)
- Monorepo: pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- Backend: Fastify + Socket.io; Drizzle ORM; Redis (GEO + Pub/Sub + BullMQ); Postgres+PostGIS
- Frontend: Vite + React + Tailwind + MapLibre GL JS + OpenFreeMap
- Dispatch: sequential offer, 15s window, max 3 reassignments, atomic Redis Lua accept
- State machine: hand-rolled typed transition table + `order_events` audit log streamed to UI
- Dev DB/Redis via cloud free tiers (.env URLs); docker-compose.yml for reviewers
- Auth: zero-friction ephemeral sessions; production-grade Rider/Order schema

## Completed Features & Tasks
- (none yet — planning complete)

## Modified Files & Architecture Notes
- (none yet)

## Known Issues / Blockers
- No Docker locally (4GB RAM) — dev uses cloud Neon.tech + Redis Cloud via .env
- OSRM public demo API has rate limits; straight-line fallback required

## Next Immediate Steps (Implementation Roadmap)
1. Scaffold monorepo: pnpm workspaces, apps/api, apps/web, packages/shared, tooling (TS, ESLint, Prettier)
2. Backend: Fastify bootstrap, Drizzle schema (riders, orders, order_events) + PostGIS migrations, .env config
3. Redis layer: GEO helpers (add/update/remove rider), Pub/Sub channels, BullMQ queues (dispatch + timeout)
4. Core domain: order service, rider service, dispatch state machine (typed transition table)
5. Real-time: Socket.io gateway broadcasting rider GPS + order state transitions + audit events
6. Atomic accept endpoint guarded by Redis Lua script; BullMQ delayed job for 15s timeout + reassignment
7. Frontend: MapLibre map, order creation form, rider markers with smooth interpolation, live audit log panel
8. "Simulate Riders in Dhaka" mode: spawn virtual riders, configurable accept/decline, OSRM road routing
9. docker-compose.yml + .env.example (cloud URLs + TLS) + README
10. Verification: build/typecheck/tests, manual demo walkthrough
