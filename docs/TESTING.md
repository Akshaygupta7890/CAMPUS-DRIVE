# Test report (27 Dec 2026)

| Suite | Result | Scope |
|---|---|---|
| Backend integration (`cd backend && npm test`) | 10/10 passed | Real PostgreSQL 16 and real migration; **fake** Supabase Auth and Storage |
| Frontend (`cd frontend && npm test`) | 5/5 passed | jsdom with mocked API |
| Local browser walkthrough | passed | Signup, workspace, upload, versions, restore, share download, invite join |
| Builds (backend, frontend) | passed | |

Backend covers: health, auth rejection, upload/list/download, disguised files, quota with concurrent uploads, 3-version retention, restore, delete, share expiry and revocation, cross-tenant rejection, roles, activity, RLS.

**Not tested:** live Supabase Auth/Storage, password reset email, deployed environment, PDF rendering inside the preview frame, k6, persistence after a Render restart.

Backend tests need a local PostgreSQL; set `TEST_DATABASE_URL` if it is not `postgres://postgres:postgres@127.0.0.1:5432/postgres`.
