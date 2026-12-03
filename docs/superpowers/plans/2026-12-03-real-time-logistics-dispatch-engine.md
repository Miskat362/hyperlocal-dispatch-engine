# Real-Time Logistics & Rider Dispatch Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a TypeScript-first fullstack dispatch core that matches delivery requests to nearby riders via Redis GEO, handles concurrent acceptance atomically, tracks live GPS over WebSockets, and runs an event-driven order state machine with auto-reassignment — plus a "Simulate Riders in Dhaka" mode and a live audit-log panel.

**Architecture:** pnpm monorepo (`apps/api`, `apps/web`, `packages/shared`). Backend: Fastify + Socket.io, Drizzle over Postgres+PostGIS, Redis for GEO/Pub/Sub/BullMQ. Hand-rolled typed state-machine transition table. Atomic accept via Redis Lua. Sequential dispatch with a 15s BullMQ delayed timeout and up to 3 reassignments.

**Tech Stack:** TypeScript (strict), Fastify, Socket.io, Drizzle ORM, Postgres+PostGIS, Redis (ioredis), BullMQ, Vite, React, Tailwind, MapLibre GL JS, Zod, pnpm, Vitest.

**Spec:** `TECH_STACK.md`, `PROGRESS.md` (project root).

## Global Constraints

- TypeScript strict; no `any`; conventional commits.
- Primary dev uses cloud DB/Redis via `.env` (`DATABASE_URL`, `REDIS_URL`) with TLS; `docker-compose.yml` kept for reviewers.
- Acceptance window 15s; max 3 reassignments → `NO_RIDER_FOUND`.
- Zero-friction auth: ephemeral session ID in `localStorage`.
- Map tiles: OpenFreeMap (no API keys); OSRM with straight-line fallback.

## Review Focus

- Two riders accepting the same order in the same millisecond → only one wins; the other gets "already taken".
- BullMQ timeout firing exactly as a late accept lands → accept rejected, order reassigned.
- Offer sent to a rider who goes offline before accepting → reassign without hanging.
- Order created with zero riders in radius → immediate `NO_RIDER_FOUND`, no infinite retry.
- OSRM route fetch fails → simulator falls back to straight line without crashing.

---

### Task 1: Monorepo scaffold + shared package

**Files:**
- Create: `pnpm-workspace.yaml`, `package.json`, `tsconfig.base.json`, `.gitignore`
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/{index,types,schemas,events}.ts`
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/src/index.ts`
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`, `apps/web/tailwind.config.js`, `apps/web/index.html`, `apps/web/src/main.tsx`

**Interfaces:**
- Produces: shared types `OrderState`, `OrderEvent`, `RiderStatus`, `Order`, `Rider`, `OrderEventRecord`; Zod schemas `createOrderSchema`, `riderLocationSchema`; socket event constants `SocketEvents`.

- [ ] **Step 1: Create workspace config and base tsconfig** with strict mode, `paths` for `@shared/*`.

- [ ] **Step 2: Implement shared types** in `packages/shared/src/types.ts` (as specified above).

- [ ] **Step 3: Implement Zod schemas** in `packages/shared/src/schemas.ts`: `createOrderSchema` (pickupLat, pickupLng, dropoffLat, dropoffLng, customerId), `riderLocationSchema` (riderId, lat, lng), `acceptOrderSchema` (orderId, riderId).

- [ ] **Step 4: Implement socket event contracts** in `packages/shared/src/events.ts`: constants `RIDER_LOCATION`, `ORDER_STATE_CHANGED`, `ORDER_EVENT`, `DISPATCH_OFFER`, `DISPATCH_TIMEOUT`; typed payload interfaces.

- [ ] **Step 5: Scaffold empty Fastify app** (`apps/api/src/index.ts`) that starts on `PORT` and logs ready; scaffold Vite React app with Tailwind.

- [ ] **Step 6: Verify build** — Run: `pnpm -r build` (or `tsc --noEmit` per package). Expected: PASS with no errors.

- [ ] **Step 7: Commit** — `git commit -m "chore: scaffold monorepo with shared package"`

---

### Task 2: Database schema + Drizzle migrations (Postgres+PostGIS)

**Files:**
- Create: `apps/api/src/db/client.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle.config.ts`
- Create: `apps/api/drizzle/0001_init.sql` (migration with PostGIS extension + geometry column + spatial index)
- Create: `apps/api/src/db/migrate.ts`

**Interfaces:**
- Consumes: `OrderState`, `OrderEvent`, `RiderStatus` from shared.
- Produces: Drizzle tables `riders`, `orders`, `orderEvents`; `db` client export; migration runner.

- [ ] **Step 1: Write schema** in `schema.ts`: `riders` (id uuid pk, name text, status enum, lat double, lng double, location geography(Point,4326), lastSeen timestamp, createdAt), `orders` (id uuid pk, customerId text, pickupLat/lng, dropoffLat/lng, state enum, riderId fk nullable, attemptedRiderIds text[], createdAt, updatedAt), `orderEvents` (id uuid pk, orderId fk, fromState enum nullable, toState enum, event enum, riderId fk nullable, createdAt).

- [ ] **Step 2: Write migration SQL** enabling `CREATE EXTENSION IF NOT EXISTS postgis;`, creating enums, tables, and a GIST spatial index on `riders.location`.

- [ ] **Step 3: Implement db client** using `postgres` (postgres-js) + Drizzle, reading `DATABASE_URL`.

- [ ] **Step 4: Implement migrate runner** that applies migrations on startup (idempotent).

- [ ] **Step 5: Verify** — Run migration against Neon/Postgres; query `\d riders` shows geometry column + index. Expected: PASS.

- [ ] **Step 6: Commit** — `git commit -m "feat(db): add Drizzle schema and PostGIS migrations"`

---

### Task 3: Redis layer (client, GEO, Pub/Sub)

**Files:**
- Create: `apps/api/src/redis/client.ts`, `apps/api/src/redis/geo.ts`, `apps/api/src/redis/pubsub.ts`

**Interfaces:**
- Produces: `redis` client, `redisSub` subscriber; `addRiderGeo(riderId, lng, lat)`, `removeRiderGeo(riderId)`, `nearbyRiders(lng, lat, radiusKm): string[]`; `publish(channel, payload)`, `subscribe(channel, handler)`.

- [ ] **Step 1: Implement Redis client** (ioredis) reading `REDIS_URL`, with TLS support (`tls: {}` when URL uses `rediss://`).

- [ ] **Step 2: Implement GEO helpers** using `GEOADD`, `GEORADIUS`/`GEOSEARCH`, `ZREM`.

- [ ] **Step 3: Implement Pub/Sub wrappers** with typed channel names.

- [ ] **Step 4: Write unit tests** for `nearbyRiders` (mock ioredis) asserting radius filtering and empty result. Run: `vitest run redis/geo.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(redis): add client, GEO helpers, pubsub"`

---

### Task 4: State machine (typed transition table)

**Files:**
- Create: `apps/api/src/domain/state-machine.ts`
- Test: `apps/api/src/domain/state-machine.test.ts`

**Interfaces:**
- Produces: `transitions` record, `transition(state, event): OrderState | null`, `isTerminal(state): boolean`.

- [ ] **Step 1: Write failing tests** covering: CREATED→DISPATCHING on DISPATCH; OFFERED→ACCEPTED on ACCEPT; OFFERED→DISPATCHING on TIMEOUT/DECLINE; DISPATCHING→NO_RIDER_FOUND on EXHAUST; terminal states reject all events; invalid transition returns null.

- [ ] **Step 2: Run tests** — Expected: FAIL (not defined).

- [ ] **Step 3: Implement** the transition table and helpers.

- [ ] **Step 4: Run tests** — Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(domain): add typed order state machine"`

---

### Task 5: Order + Rider domain services

**Files:**
- Create: `apps/api/src/domain/orders.ts`, `apps/api/src/domain/riders.ts`
- Test: `apps/api/src/domain/orders.test.ts`, `riders.test.ts`

**Interfaces:**
- Consumes: `db`, `transition`, shared types.
- Produces: `createOrder(input)`, `getOrder(id)`, `updateOrderState(id, event, riderId?)`, `recordOrderEvent(...)`, `setRiderStatus(id, status)`, `upsertRiderLocation(id, lat, lng)`, `getRider(id)`.

- [ ] **Step 1: Write failing tests** for createOrder (persists + records CREATED event), updateOrderState (applies transition, records event, throws on invalid), setRiderStatus.

- [ ] **Step 2: Run tests** — Expected: FAIL.

- [ ] **Step 3: Implement services** with Drizzle queries; `updateOrderState` uses `transition()` and inserts an `orderEvents` row; updates `riders.location` via raw SQL `ST_SetSRID(ST_MakePoint(lng,lat),4326)`.

- [ ] **Step 4: Run tests** — Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(domain): add order and rider services"`

---

### Task 6: Dispatch orchestrator + BullMQ + atomic accept (Lua)

**Files:**
- Create: `apps/api/src/queues/dispatch-queue.ts`, `apps/api/src/queues/lua/accept.lua`, `apps/api/src/domain/dispatch.ts`
- Test: `apps/api/src/domain/dispatch.test.ts`

**Interfaces:**
- Consumes: `nearbyRiders`, `redis`, `updateOrderState`, `transition`, shared types.
- Produces: `startDispatch(orderId)`, `handleOfferTimeout(orderId, attempt)`, `acceptOrder(orderId, riderId): {ok, reason?}`.

- [ ] **Step 1: Write Lua script** `accept.lua`: returns 1 only if `GET order:offer:{orderId}` == riderId, then `DEL`s the key.

- [ ] **Step 2: Write failing tests**: concurrent accept (two riders, one wins); timeout-then-late-accept rejected; offer to a rider who goes offline → reassign; exhaust after 3 attempts → NO_RIDER_FOUND; no riders in radius → immediate NO_RIDER_FOUND.

- [ ] **Step 3: Implement dispatch orchestrator**: `startDispatch` sets state DISPATCHING, gets nearby online riders excluding attempted, if none → EXHAUST (if attempted>0) else NO_RIDER_FOUND immediately (first dispatch with none → NO_RIDER_FOUND). Otherwise pick nearest not attempted, set Redis offer key `order:offer:{orderId}` = riderId with TTL 15s, state OFFERED, enqueue delayed timeout job (15s), publish DISPATCH_OFFER.

- [ ] **Step 4: Implement BullMQ worker**: on timeout job, if offer key still present for that rider → remove, transition OFFERED→DISPATCHING, append rider to attempted, call startDispatch; if attempts >=3 → transition to NO_RIDER_FOUND + publish.

- [ ] **Step 5: Implement `acceptOrder`**: run Lua; if 0 return `{ok:false, reason:'not_holder'}`. Then `UPDATE orders ... WHERE state='OFFERED'`; if 0 rows → `{ok:false, reason:'stale'}`. On success: set rider status ON_DELIVERY, remove from GEO, transition ACCEPTED, cancel pending timeout job, publish.

- [ ] **Step 6: Run tests** — Expected: PASS.

- [ ] **Step 7: Commit** — `git commit -m "feat(dispatch): sequential offer, atomic accept, timeout reassignment"`

---

### Task 7: Socket.io realtime gateway

**Files:**
- Create: `apps/api/src/realtime/gateway.ts`
- Modify: `apps/api/src/index.ts`

**Interfaces:**
- Produces: `io` instance; broadcasts `RIDER_LOCATION`, `ORDER_STATE_CHANGED`, `ORDER_EVENT`, `DISPATCH_OFFER`.

- [ ] **Step 1: Implement gateway** attached to Fastify HTTP server; handle client connections, room joins by orderId; subscribe to Redis Pub/Sub channels and re-broadcast to Socket.io clients.

- [ ] **Step 2: Wire** `publish()` calls from orders/riders/dispatch to Redis Pub/Sub.

- [ ] **Step 3: Verify** — connect a test client, trigger an order, observe `ORDER_STATE_CHANGED` event. Expected: PASS.

- [ ] **Step 4: Commit** — `git commit -m "feat(realtime): socket.io gateway bridging redis pubsub"`

---

### Task 8: Fastify routes + wiring

**Files:**
- Create: `apps/api/src/routes/orders.ts`, `riders.ts`, `simulate.ts`
- Modify: `apps/api/src/index.ts`

**Interfaces:**
- Produces: REST endpoints `POST /orders`, `GET /orders/:id`, `POST /orders/:id/accept`, `POST /orders/:id/decline`, `POST /riders` (register), `PATCH /riders/:id/location`, `POST /riders/:id/status`, `POST /simulate/spawn`.

- [ ] **Step 1: Implement routes** with Zod validation (shared schemas), calling domain services + dispatch.

- [ ] **Step 2: Implement simulate spawn endpoint** that creates N virtual riders in Dhaka (random coords around 23.8103,90.4125) with status ONLINE and GEO entries.

- [ ] **Step 3: Add CORS + error handler**; mount routes.

- [ ] **Step 4: Verify** — Run: `curl -X POST localhost:3000/orders ...` returns order with state. Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(api): rest routes and simulate spawn endpoint"`

---

### Task 9: Frontend map + order creation + live tracking

**Files:**
- Create: `apps/web/src/lib/socket.ts`, `apps/web/src/lib/api.ts`, `apps/web/src/state/store.ts`, `apps/web/src/components/MapView.tsx`, `OrderForm.tsx`, `RiderMarker.tsx`, `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: shared types/schemas, socket events.
- Produces: interactive map with rider markers animating on `RIDER_LOCATION`; order creation form; order state badge.

- [ ] **Step 1: Implement socket client** singleton connecting to `VITE_API_URL`.

- [ ] **Step 2: Implement Zustand store** holding riders (id→{lat,lng}), orders, selectedOrderId.

- [ ] **Step 3: Implement MapView** with MapLibre + OpenFreeMap style; add rider markers; animate position updates via requestAnimationFrame interpolation.

- [ ] **Step 4: Implement OrderForm** posting to `/orders` with map click for pickup/dropoff.

- [ ] **Step 5: Wire live updates** — on `RIDER_LOCATION` update store; on `ORDER_STATE_CHANGED` update order badge.

- [ ] **Step 6: Verify** — Run dev server, spawn riders, create order, observe markers + state badge. Expected: PASS (manual).

- [ ] **Step 7: Commit** — `git commit -m "feat(web): map, order form, live rider tracking"`

---

### Task 10: Dhaka rider simulator

**Files:**
- Create: `apps/web/src/components/SimulatorPanel.tsx`
- Modify: `apps/api/src/routes/simulate.ts` (movement worker)
- Create: `apps/api/src/simulator/movement.ts`

**Interfaces:**
- Consumes: riders, OSRM API, GEO helpers.
- Produces: `POST /simulate/start {count, acceptRate, speedKmh}`; `POST /simulate/stop`; background loop moving riders along OSRM routes with straight-line fallback, broadcasting `RIDER_LOCATION`, and auto-accepting offers per configured accept rate (2–4s delay, occasional decline).

- [ ] **Step 1: Implement backend movement loop** using `setInterval`; for each online simulated rider, fetch OSRM route to next waypoint; fallback to straight-line lerp; update GEO + DB + publish `RIDER_LOCATION`.

- [ ] **Step 2: Implement simulated accept behavior** — when a simulated rider receives `DISPATCH_OFFER`, accept after 2–4s with probability `acceptRate`, else decline after 1–3s.

- [ ] **Step 3: Implement SimulatorPanel UI** — count slider, accept-rate slider, start/stop buttons, status.

- [ ] **Step 4: Verify** — start simulator with 10 riders; create order; watch offer → (sometimes) timeout → reassign → accept; rider moves along roads. Expected: PASS (manual).

- [ ] **Step 5: Commit** — `git commit -m "feat(sim): dhaka rider simulator with osrm routing"`

---

### Task 11: Live audit log panel

**Files:**
- Create: `apps/web/src/components/AuditLog.tsx`
- Modify: `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: `ORDER_EVENT` socket events, `orderEvents` data.

- [ ] **Step 1: Implement AuditLog component** — collapsible panel listing events (timestamp, orderId short, from→to, event, rider) in reverse chronological order; auto-scroll; filter by orderId.

- [ ] **Step 2: Wire** `ORDER_EVENT` socket subscription to store; render panel.

- [ ] **Step 3: Verify** — create order, watch events stream in real time. Expected: PASS (manual).

- [ ] **Step 4: Commit** — `git commit -m "feat(web): live system events audit log panel"`

---

### Task 12: docker-compose + .env.example + README + verification

**Files:**
- Create: `docker-compose.yml`, `apps/api/.env.example`, `apps/web/.env.example`, `README.md`

- [ ] **Step 1: Write docker-compose.yml** with Postgres+PostGIS and Redis services for reviewers.

- [ ] **Step 2: Write .env.example files** with `DATABASE_URL`, `REDIS_URL` (including `rediss://` TLS example), `PORT`, `VITE_API_URL`.

- [ ] **Step 3: Write README** with setup (cloud dev + docker), architecture diagram (text), demo walkthrough.

- [ ] **Step 4: Run full verification** — `pnpm -r build`, `pnpm -r test`, start api + web, manual demo walkthrough. Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "chore: docker, env, readme, verification"`
