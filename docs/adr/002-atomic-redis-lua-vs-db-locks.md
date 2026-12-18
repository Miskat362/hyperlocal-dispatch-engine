# ADR 002 — Atomic Accept via Redis Lua + BullMQ Delayed Jobs (vs DB locks)

## Status
Accepted

## Context
Concurrent `acceptOrder` calls (double taps, retries, simulator races) must let exactly one rider win an offer; offers also expire after 15 s and must reassign.

## Decision
- Acceptance is gated by an atomic Redis Lua script (`apps/api/src/queues/lua/accept.lua`): `GET order:offer:{id}` must equal the caller's riderId, then `DEL` it, returning 1/0. Redis single-threading makes this lock-free and race-free.
- The DB update is a conditional `UPDATE ... WHERE state = 'OFFERED'` so a late/stale accept cannot overwrite an already-accepted order.
- Offer expiry and reassignment use **BullMQ delayed jobs** (15 s) on a separate Redis connection, decoupling timeout scheduling from the request path.

## Consequences
- No database row locks or advisory locks on the hot path; contention is resolved in Redis.
- Losers receive `{ ok: false, reason: 'not_holder' | 'stale' }` without mutating state.
- BullMQ adds operational surface (worker process) but gives durable, retryable timeouts.