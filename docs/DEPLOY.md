# Deploy (about 20 minutes, free tiers, no card)

Never paste keys into chat, code or GitHub. Enter them only in the Render/Vercel dashboards.

## 1. Supabase
1. New project (free). Use a database password with only letters and numbers.
2. **SQL Editor** → paste all of `supabase/migrations/0001_init.sql` → **Run** (once). This also creates the private bucket.
3. **Authentication → Sign In / Providers → Email**: turn **Confirm email** OFF.
4. Copy from the dashboard: Project URL, the `anon` (or publishable) key, the `service_role` (or secret) key.
5. **Connect** button → **Session pooler** connection string. Replace `[YOUR-PASSWORD]`. (The direct connection is IPv6-only and fails on Render.)
6. Recommended: **Database settings → SSL** → download the certificate (for `DATABASE_CA_CERT`). If skipped, traffic is encrypted but the server certificate is not verified.

## 2. GitHub
Create an empty **public** repo `campusdrive`. In the unzipped folder:

    git remote add origin https://github.com/YOUR_USERNAME/campusdrive.git
    git push -u origin main

No git? Use "uploading an existing file" on the repo page and drag in the folder contents.

## 3. Render (backend)
**New → Blueprint** → pick the repo (it reads `render.yaml`). Enter:

| Variable | Value |
|---|---|
| SUPABASE_URL | project URL |
| SUPABASE_ANON_KEY | anon / publishable key |
| SUPABASE_SERVICE_ROLE_KEY | service_role / secret key |
| DATABASE_URL | session pooler string |
| DATABASE_CA_CERT | certificate text (or leave empty) |
| FRONTEND_URL | `http://localhost:5173` for now |

If Render asks for a card, stop and use **New → Web Service** instead: root `backend`, build `npm ci --include=dev && npm run build`, start `npm start`, instance **Free**, same variables plus `NODE_ENV=production`.

Check `https://YOUR-API.onrender.com/health` shows `"database":"connected"`.

## 4. Vercel (frontend)
Import the repo → **Root Directory: `frontend`** → framework Vite → add `VITE_API_URL` = your Render URL (no trailing slash) → Deploy.

## 5. Connect them
1. Render → Environment → set `FRONTEND_URL` to the exact Vercel URL (no trailing slash) → save and redeploy.
2. Supabase → Authentication → URL Configuration: **Site URL** = Vercel URL; add **Redirect URL** `https://YOUR-APP.vercel.app/reset-password`.

## 6. Verify live
Sign up → create workspace → upload a PDF → preview → upload the same name again → restore → share → open link in a private window → wait 10 minutes → link shows expired (HTTP 410) → Render "Manual Deploy → Restart" → files are still there.

Notes: the free Render service sleeps when idle, so open `/health` a minute before demoing. Supabase's built-in email only delivers to your project team's addresses, so demo password reset with that address.
