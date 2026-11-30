import http from 'k6/http';
import { check } from 'k6';
import { sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const dashboardDuration = new Trend('dashboard_duration_ms', true);
const testFailures = new Rate('test_failures');

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const EMAIL = __ENV.TEST_EMAIL;
const PASSWORD = __ENV.TEST_PASSWORD;

export const options = {
  stages: [
    // Concurrent-load phase: establish and hold moderate concurrency.
    { duration: '30s', target: 10 },
    { duration: '60s', target: 25 },
    { duration: '60s', target: 50 },
    { duration: '30s', target: 0 },

    // Stress phase: progressively push beyond the baseline.
    { duration: '30s', target: 50 },
    { duration: '60s', target: 75 },
    { duration: '60s', target: 100 },
    { duration: '30s', target: 125 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    dashboard_duration_ms: ['p(95)<1500'],
  },
};

export function setup() {
  if (!EMAIL || !PASSWORD) {
    throw new Error('Set TEST_EMAIL and TEST_PASSWORD environment variables.');
  }
  const login = http.post(`${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { phase: 'setup' } }
  );
  const ok = check(login, { 'login succeeded': (r) => r.status === 200 });
  if (!ok) throw new Error(`Login failed (HTTP ${login.status}). Check test account and BASE_URL.`);
  const cookie = login.cookies?.civicconnect_session?.[0]?.value;
  if (!cookie) throw new Error('Login response did not contain civicconnect_session cookie.');
  return { cookie };
}

export default function (data) {
  const res = http.get(`${BASE_URL}/api/dashboard/summary`, {
    headers: { Cookie: `civicconnect_session=${data.cookie}` },
    tags: { endpoint: 'dashboard-summary' },
  });
  dashboardDuration.add(res.timings.duration);
  const ok = check(res, {
    'dashboard status is 200': (r) => r.status === 200,
    'dashboard response is JSON': (r) => (r.headers['Content-Type'] || '').includes('application/json'),
  });
  testFailures.add(!ok);
  sleep(0.2);
}

export function handleSummary(data) {
  return {
    'integrated-test-summary.json': JSON.stringify(data, null, 2),
  };
}
