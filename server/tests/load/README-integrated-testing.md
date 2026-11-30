# CivicConnect AI — Integrated Load, Stress & Performance Test

One read-only k6 suite for the existing CivicConnect API. It performs sequential concurrent-load and stress phases against `/api/dashboard/summary`, then writes k6's consolidated JSON summary.

## Safety / prerequisites
- Run against your local/staging backend only, not a public production service.
- Start existing containers (do not recreate them): `docker start civicconnect-postgres civicconnect-redis`
- Start backend as usual (`npm run dev` in `server`).
- Use a test account. This test only reads dashboard data; it does not create or modify complaints.
- Ensure k6 is installed.

## Run (PowerShell)
From the extracted test folder:

```powershell
$env:BASE_URL = "http://localhost:4000"
$env:TEST_EMAIL = "your-test-account-email"
$env:TEST_PASSWORD = "your-test-account-password"
k6 run .\integrated-load-stress-analysis.js
```

The test ramps through 10/25/50 VUs (concurrent-load phase), then 50/75/100/125 VUs (stress phase), with gradual ramp-up/down. It is a single run and a single output report file.

The generated `integrated-test-summary.json` includes aggregate metrics. Review `http_req_duration` (average, p90, p95, max), `http_req_failed`, `http_reqs`, iterations and custom `dashboard_duration_ms`. This is a controlled synthetic test, not a guarantee of real-world capacity.

If failures, latency or resource exhaustion occur, stop the test and lower the final targets. Authentication is performed once in setup and uses the session cookie returned by CivicConnect.
