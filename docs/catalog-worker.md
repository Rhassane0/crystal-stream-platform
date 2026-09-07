# Catalog worker deployment

The request-serving API and the catalog worker use the same build but different entry points.

## API process

```text
BACKGROUND_WORKERS_ENABLED=false
WORKER_ROLE=api
CATALOG_QUEUE_ENABLED=true
CATALOG_REQUEST_REFRESH_ENABLED=false
```

The API issues sessions, enqueues deduplicated catalog jobs, serves Redis or Postgres snapshots, and returns HTTP `202` with `retryAfterSeconds` when a first catalog is still being prepared.

## Worker process

```text
BACKGROUND_WORKERS_ENABLED=true
WORKER_ROLE=catalog
CATALOG_QUEUE_ENABLED=true
CATALOG_REQUEST_REFRESH_ENABLED=false
```

Start it with:

```powershell
pnpm --filter @iptv/api build
pnpm --filter @iptv/api start:catalog-worker
```

`IPTV_PROVIDER_MAX_CONCURRENT` bounds simultaneous work per upstream hostname across worker replicas through Redis leases, while `IPTV_PROVIDER_MAX_WAITING` bounds queued callers inside each process. Start with one replica and scale only after the load tests demonstrate a need.

Vercel request functions must not host the continuous worker loop. Deploy the worker to a continuously running container/service with the same `DATABASE_URL`, `REDIS_URL`, and IPTV encryption keys as the API.

## Rollout order

1. Apply the durable catalog migration.
2. Deploy and health-check the worker with request refresh still enabled.
3. Confirm queued jobs reach `succeeded` and durable snapshots/pages are readable.
4. Set `CATALOG_REQUEST_REFRESH_ENABLED=false` on the API.
5. Verify first-login `202` retry behavior and cached repeat login.

Never disable request refresh before a healthy worker is consuming the queue.
