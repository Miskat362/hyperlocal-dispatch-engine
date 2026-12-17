# Progress

## Current Project Phase
Implementation complete (Tasks 1–20): end-to-end rider telemetry & simulator fix; branch fix/end-to-end-rider-telemetry-and-sim

## Agreed Architecture (Summary)
- Monorepo: pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- Backend: Fastify + Socket.io; Drizzle ORM; Redis (GEO + Pub/Sub + BullMQ); Postgres+PostGIS
- Frontend: Vite + React + Tailwind + MapLibre GL JS + OpenFreeMap
- Dispatch: sequential offer, 15s window, max 3 reassignments, atomic Redis Lua accept
- State machine: hand-rolled typed transition table + `order_events` audit log streamed to UI
- Dev DB/Redis via cloud free tiers (.env URLs); docker-compose.yml for reviewers
- Auth: zero-friction ephemeral sessions; production-grade Rider/Order schema

## Completed Features & Tasks
- Task 1: monorepo scaffold + shared package
- Task 2: Drizzle schema + PostGIS migrations
- Task 3: Redis client, GEO helpers, pubsub (+ tests)
- Task 4: typed order state machine (+ tests)
- Task 5: order & rider domain services
- Task 6: dispatch orchestrator, BullMQ timeout, atomic accept (Lua) (+ tests)
- Task 7: Socket.io gateway bridging Redis pubsub
- Task 8: REST routes + simulate spawn
- Task 9: frontend map, order form, live rider tracking
- Task 10: Dhaka rider simulator (OSRM + fallback)
- Task 11: live audit log panel
- Task 12: docker-compose, .env.example, README, verification
- Task 13: frontend UI upgrade — custom rotating bike markers with status rings, pickup/dropoff pins + OSRM route polylines, map click drafting, Dhaka hotspots, floating KPI bar, active orders card with 15s countdown, rider registration on spawn/simulator start
- Task 14: full automated delivery lifecycle (PICKED_UP/DELIVERED), stale rider cleanup on spawn/start, Redis-persisted simulated rider IDs, KPI/active-order/marker state updates
- Task 15: fix rider route stall (OSRM fetch timeout + straight-line fallback, 40m arrival snap), clear completed order pins/routes on map, fix Dhaka hotspot coords, clear riders on spawn/start to avoid KPI double-count; branch fix/simulator-routing-and-map-cleanup
- Task 16: fix TO_DROPOFF OSRM fallback (in-memory route cache + 600ms retry) and sequential U-turn arrival (<=15m on final segment); backend /route endpoint + MapView reuse; branch fix/dropoff-osrm-and-uturn-arrival
- Task 17: fix rider movement tick (incremental waypoint advancement + sequential arrival) and BullMQ offer timeout reassignment (guard allows expired offer key); verified live: rider completes PICKED_UP -> DELIVERED and ignored offer reassigns after 15s; branch fix/movement-tick-and-timeout-reassign
- Task 18: compact sidebar layout, floating map legend + socket status pill, live accept-rate slider, unified 6-char rider labels, spawn sets simulator running; branch feat/ui-polish-and-live-sim-controls
- Task 19: bulletproof simulator movement (fix frozen bike on accept/config update): reset waypoint index on leg switch, guarantee >=2 waypoints, centralize route building, reentrancy guard, config update without touching timer; added movement.test.ts (3 tests); branch fix/bulletproof-simulator-movement
- Task 20: end-to-end rider telemetry & simulator fix: 1000ms tick, phase-based speeds (idle ~40m, delivery ~135m), publish heading/status, gateway broadcasts alias, frontend applies heading, spawn auto-starts simulator, acceptRate evaluated after 1.5s, GET /riders active only, direct onOrderAccepted from acceptOrder; branch fix/end-to-end-rider-telemetry-and-sim

## Modified Files & Architecture Notes
- See git log for per-task commits.

## Known Issues / Blockers
- OSRM public demo API rate limits; straight-line fallback implemented.
- No Docker locally; dev uses cloud Neon/Redis via .env.
- DB-dependent tests pass with .env (Neon + Redis Cloud verified).

## Next Immediate Steps (Implementation Roadmap)
- Merge fix/bulletproof-simulator-movement PR on GitHub.
- Manual demo walkthrough with cloud DB/Redis credentials.
- Merge feat/web-dispatch-ui PR on GitHub.
- Review/merge fix/dropoff-osrm-and-uturn-arrival PR on GitHub.
