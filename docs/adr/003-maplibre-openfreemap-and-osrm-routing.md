# ADR 003 — MapLibre GL JS + OpenFreeMap + Cached OSRM Routing (vs paid map APIs)

## Status
Accepted

## Context
The UI needs smooth 60 fps real-time rider tracking on a map with road-following routes, but the project must stay zero-billing and open-source.

## Decision
- **MapLibre GL JS** renders vector tiles on the GPU for 60 fps marker animation.
- **OpenFreeMap** provides free vector tiles with no API key.
- **OSRM public demo API** supplies road-following routes, with an in-memory cache and a 3 s timeout + straight-line fallback to survive rate limits/outages.

## Consequences
- Zero billing and no vendor lock-in; works offline-ish via fallback.
- OSRM demo endpoint is rate-limited and not SLA-backed; production should self-host OSRM or use a managed router.
- Route cache is process-local and lost on restart.