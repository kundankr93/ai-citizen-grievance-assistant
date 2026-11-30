# CivicConnect Redis Cache Integration

This integration adds Redis cache-aside caching for dashboard summary and complaint list GET requests. Cache keys include user identity, role, department and query parameters for access isolation. Cache TTLs: dashboard 45 seconds; complaint lists 30 seconds. Mutations invalidate dashboard and complaint-list cache prefixes. Redis is designed to fail open (API continues if Redis is unavailable).

## 1. Install
From `server/`: `npm install` (Redis client dependency is added to package.json).

## 2. Start services
From project root: `docker compose up -d postgres redis`.

## 3. Environment
Add `REDIS_URL=redis://localhost:6379` to server environment for local development. For a hosted environment, use the provider's Redis URL and ensure network access.

## 4. Run
From `server/`: `npm run dev`.

## 5. Verify
Use the dashboard and complaints list endpoints twice; Redis should cache successful responses. Redis keys are prefixed `cc:`. Inspect with `docker exec -it civicconnect-redis redis-cli` and commands such as `KEYS cc:*` (use SCAN in production).

## Notes
- This is a first integration slice; notifications, users, AI endpoints, and complaint detail endpoints are not cached.
- Cached complaint-list results are per user identity/role/department and query filters.
- This patch invalidates broad cache prefixes after complaint create, assignment, status updates and comments.
- SLA escalation is not tied to dashboard cache; the scheduled escalation runner remains in place.
- Test with your project's typecheck/test scripts before deployment.


## Audit hardening update
- Cache keys for complaint-list query parameters are normalized recursively by key order.
- Cache invalidation increments a shared generation counter before deleting prefix-matched keys.
- Cache-aside loaders check the generation again before writing, reducing stale repopulation from concurrent in-flight reads.
- Redis remains optional: when unavailable, cache operations fall back to database loaders.
