# Security decisions

- **Two layers of tenant isolation.** The API checks membership on every request from the database, never from client claims. RLS separately limits direct Supabase Data API access to your own tenants, read-only. The API connects as the table owner, which bypasses RLS, so the API checks are the primary control.
- **Frontend has no Supabase keys.** The service-role key exists only on the backend.
- **Private bucket**, random object paths, no storage policies; downloads use signed URLs of at most 60 seconds, issued after authorization.
- **Files are identified by content signature plus extension.** DOCX must contain the Word parts inside the ZIP. This is not malware scanning.
- **Share tokens** are 256-bit random; only SHA-256 hashes are stored; expiry uses database time.
- **Quota** is checked under a per-tenant row lock. Orphaned objects are tracked in `storage_cleanup` and retried.
- Helmet, CORS allow-list, Zod validation, parameterized SQL, rate limits, generic 500 errors, no tokens in application logs (hosting access logs may still record request URLs).

## Policy
Members can view, download, upload and share any file in their workspace. Uploading an existing name adds a version (even to another member's file, per the problem statement). Delete and restore: uploader or owner.

## Known limitations
- Sessions are kept in `localStorage`, so an XSS bug would expose them. An access token stays valid until it expires even after logout.
- Without `DATABASE_CA_CERT` the database certificate is not verified.
- A share link already redirected gives a storage URL valid for up to 60 s (never beyond link expiry).
- `npm audit` (production) reports advisories in zod 3 and react-router 6; major upgrades are pending.
- No MFA, no malware scanning, email confirmation disabled for the demo.

## Checklist
- [x] Cross-tenant requests rejected (tested)
- [x] RLS (tested on local PostgreSQL with stubs)
- [x] Type and quota enforcement (tested)
- [x] `.env` ignored by git
- [ ] Verify bucket is private on the live project
- [ ] Re-enable email confirmation with custom SMTP for real use
