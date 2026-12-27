# Scaling to 800 concurrent students

The free tiers are **not** claimed to support 800 concurrent users. This has not been load tested in production.

1. **800 simultaneous logins:** login goes through the API to Supabase Auth. Supabase rate-limits auth per IP, and all logins reach it from the API's IP; the API also allows 60 auth requests/min per client IP, and a campus may share one. Many logins would get HTTP 429. This is the first bottleneck.
2. **Authentication:** raise Supabase limits/plan, let clients authenticate with Supabase directly, and use asymmetric JWT keys so tokens are verified locally instead of by a call to Supabase.
3. **Database connections:** each API instance holds at most `DB_POOL_MAX` (10) connections through the Supabase pooler; extra requests queue for up to 8 s. Keep instances × pool under the pooler limit.
4. **Object storage:** downloads go straight from storage via signed URLs. Uploads pass through the API (for content validation) and are capped at 8 at a time per instance; others get 503. 800 tenants × 15 MB = 12 GB, far above free storage.
5. **API:** stateless, so instances can be added.
6. **Horizontal scaling:** multiple instances behind a load balancer; move rate-limit and upload counters to Redis. Direct-to-storage signed uploads with asynchronous validation would remove the upload bottleneck.
7. **Caching:** TanStack Query caches for 30 s; static assets on Vercel's CDN. A server cache for memberships and usage could follow.
8. **Rate limiting:** per user for signed-in routes (not per IP, because of campus NAT). In memory, per instance.
9. **Failure handling:** pool and request errors are contained; health check reports the database; failed storage deletes are queued and retried. Free Render instances sleep and have cold starts.
10. **For production:** paid always-on instances (2+), larger database compute and pooler, paid storage and auth limits, Redis, monitoring, backups.

Indexes cover tenant lists, activity and share links; all main lists are paginated. Usage is a `SUM` over one tenant's versions; a maintained counter would help with very large tenants.

## Measured locally (not production)
2 CPU cores; API, PostgreSQL and load generator on one machine; fake auth and storage; rate limits off; 30 files; 8 s per run with autocannon. Latency in ms. autocannon reports p97.5, not p95.

| Connections | Endpoint | Avg | p97.5 | p99 | Req/s | Errors |
|---|---|---|---|---|---|---|
| 25 | list files | 22 | 45 | 51 | 1092 | 0% |
| 25 | usage | 16 | 25 | 28 | 1514 | 0% |
| 50 | list files | 40 | 58 | 64 | 1217 | 0% |
| 50 | usage | 35 | 54 | 60 | 1392 | 0% |
| 100 | list files | 79 | 107 | 115 | 1248 | 0% |
| 100 | usage | 72 | 108 | 115 | 1377 | 0% |

Database-level metrics were not collected.

## Production test plan
Run `load/k6.js` at 25, 50 and 100 VUs against the deployed API; record average, p95, error rate and throughput, and watch Supabase's database reports.
