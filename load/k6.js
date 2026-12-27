// k6 run -e API=https://your-api.onrender.com -e TOKEN=<access token> -e TENANT=<id> -e VUS=25 load/k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = { stages: [{ duration: '30s', target: Number(__ENV.VUS || 25) }, { duration: '1m', target: Number(__ENV.VUS || 25) }, { duration: '15s', target: 0 }],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<1000'] } };
export default function () {
  const params = { headers: { Authorization: `Bearer ${__ENV.TOKEN}` } };
  check(http.get(`${__ENV.API}/api/files?tenantId=${__ENV.TENANT}`, params), { 'list 200': (r) => r.status === 200 });
  check(http.get(`${__ENV.API}/api/tenants/${__ENV.TENANT}/usage`, params), { 'usage 200': (r) => r.status === 200 });
  sleep(2);
}
