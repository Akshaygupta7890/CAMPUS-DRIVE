# CampusDrive

*Your Campus. Your Workspace. Your Files.*

## 1. Project overview
Secure multi-tenant document storage and sharing for college clubs, departments and societies.

It replaces files scattered over WhatsApp and personal drives with private workspaces.

**Features:** signup, login, password reset · workspaces, invitations, owner/member roles · drag-and-drop upload with progress · search, filter, sort, grid/list · PDF and image preview · 3-version history and restore · 10-minute share links with revocation · storage dashboard · activity log · duplicate-content notice.

## 2. System parameters
Defined in [`backend/src/config/systemConfig.ts`](backend/src/config/systemConfig.ts).

| Parameter | Value |
|---|---|
| Tenant storage quota | 15 MB (includes all retained versions) |
| Share link expiry | 10 minutes |
| File versions retained | 3 |
| Allowed types | PDF, PNG, JPG/JPEG, DOCX |

The bucket's per-object limit and each tenant's quota are also set in the database; update them too if you change the quota.

## 3. Technical architecture
![Architecture](docs/architecture.png)

**Stack:** React 18, Vite, TypeScript, Tailwind, shadcn-style components (Radix), React Router, TanStack Query, React Hook Form, Zod · Node, Express, TypeScript, Zod · Supabase Auth, PostgreSQL, Storage.

**Schema** ([migration](supabase/migrations/0001_init.sql)): `profiles`, `tenants`, `tenant_members`, `files`, `file_versions`, `share_links`, `activity_logs`, `invitations`, `storage_cleanup`.

**Security:** tenant checks in the API, Row Level Security, private bucket, hashed share tokens. See [SECURITY.md](docs/SECURITY.md).

## 4. Proof of zero cost
| Service | Plan |
|---|---|
| Vercel | Hobby (free) |
| Render | Free web service |
| Supabase | Free project |
| GitHub | Public repository |

No paid API or resource is used. _Add screenshots of each dashboard's plan page here._

## 5. Scaling to 800 users
The API is stateless, lists are paginated and indexed, and downloads bypass the API. Free tiers will **not** reliably serve 800 concurrent users; auth rate limits are the first bottleneck. Details and local measurements: [SCALABILITY.md](docs/SCALABILITY.md).

## 6. Setup and API
Needs Node 20+ and a Supabase project with the migration applied.

```bash
cp .env.example backend/.env     # fill in backend values
echo "VITE_API_URL=http://localhost:4000" > frontend/.env
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev   # second terminal
```
Set `FRONTEND_URL=http://localhost:5173` for local use.

- Deployment: [DEPLOY.md](docs/DEPLOY.md)
- API: [API.md](docs/API.md), [openapi.yaml](docs/openapi.yaml). Main groups: `/api/auth`, `/api/files`, `/api/tenants`, `/api/share-links`, `/s/:token`, `/health`
- Tests: `npm test` in each folder. Backend 10/10 and frontend 5/5 passed locally; live services are not covered. See [TESTING.md](docs/TESTING.md).

## 7. Important links
| Link | URL |
|---|---|
| Live frontend | _add after deployment_ |
| Backend health | _add after deployment_ |
| GitHub | _add_ |
| Demo video | _add_ |

## 8. Declaration and AI tools used
This project's code, tests, database migration, documentation and architecture diagram were generated with **Claude (Claude Sonnet 5.6, by Anthropic)**, an AI coding assistant, from my written requirements. My own work: requirements, account setup and deployment, and _describe any review or changes you make_.

Name: ____________
