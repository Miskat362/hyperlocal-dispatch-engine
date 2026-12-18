# ADR 001 — Dual Geospatial Storage: Redis GEO (hot path) + Postgres/PostGIS (audit history)

## Status
Accepted

## Context
Dispatch must find nearby riders within a 5 km radius in sub-millisecond time during the offer loop, while also retaining a durable spatial audit trail for orders and rider movements.

## Decision
- **Redis GEO** (`riders:geo`) is the hot-path radius index: `GEOADD`/`GEORADIUS`-style `GEOSEARCH` returns candidate rider IDs in O(N+log M) with no disk round-trip.
- **Postgres + PostGIS** stores the authoritative `riders.location` geography(Point,4326) and `orders` pickup/dropoff points, updated via `upsertRiderLocation`, for persistence, analytics, and audit.

## Consequences
- Radius matching stays sub-millisecond even under bursty dispatch; PostGIS is never on the critical offer path.
- Two stores must be kept in sync: status changes add/remove the rider from Redis GEO; location updates write PostGIS and publish via Pub/Sub.
- PostGIS remains the source of truth for history; Redis GEO is a rebuildable cache.