# API

Base: the Render URL. Success: `{"success":true,"data":…}`. Error: `{"success":false,"error":{"code","message"}}`.
Auth: `Authorization: Bearer <accessToken>`. Non-members receive **404** so IDs cannot be probed. Machine-readable spec: [openapi.yaml](openapi.yaml).

| Method and path | Auth | Input → result |
|---|---|---|
| GET /health | – | status, service, timestamp, database (503 if database down) |
| POST /api/auth/signup | – | email, password (8+), fullName → user, session |
| POST /api/auth/login | – | email, password → user, session |
| POST /api/auth/refresh | – | refreshToken → session |
| POST /api/auth/forgot-password | – | email |
| POST /api/auth/reset-password | – | accessToken (from email link), password |
| POST /api/auth/logout | yes | ends the refresh session |
| GET, PATCH /api/auth/me | yes | profile; PATCH fullName |
| POST /api/files | member | multipart `file`, header `x-tenant-id` → file, duplicateOf (201) |
| GET /api/files | member | tenantId, search, type=pdf\|png\|jpg\|docx, sort=name\|size\|date\|updated, order, page, limit≤100 |
| GET /api/files/:id | member | metadata |
| DELETE /api/files/:id | uploader or owner | frees storage, revokes links |
| GET /api/files/:id/download | member | signed URL (60 s); `?preview=1` for inline PDF/image |
| GET /api/files/:id/versions | member | current, items |
| POST /api/files/:id/restore | uploader or owner | version → file with a new version number |
| POST /api/files/:id/share | member | url, pageUrl, expiresAt (10 min) |
| GET /s/:token | public | 302 to file; `?info=1` metadata; 410 expired/revoked; 404 unknown |
| GET /api/share-links?tenantId= | member | 20 per page |
| DELETE /api/share-links/:id | creator or owner | revoke |
| POST /api/tenants | yes | name |
| GET /api/tenants | yes | your workspaces |
| POST /api/tenants/join | yes | code (invite code or one-time invitation) |
| GET /api/tenants/:id | member | details (invite_code only for owner) |
| PATCH /api/tenants/:id | owner | name, rotateInviteCode |
| GET /api/tenants/:id/usage | member | quota, used, remaining, percent, files, versions, byType |
| GET /api/tenants/:id/members | member | members |
| DELETE /api/tenants/:id/members/:userId | owner | remove; revokes their links and rotates code |
| POST /api/tenants/:id/invitations | owner | single-use code and URL (7 days) |
| GET /api/tenants/:id/activity | member | action, search, page, limit |

Status codes: 400 validation, 401, 403 role, 404, 409 conflict, 410 link gone, 413 quota, 415 file type, 429 rate limit, 503 busy.

```bash
curl -H "Authorization: Bearer $TOKEN" -H "x-tenant-id: $TENANT" -F "file=@notes.pdf" $API/api/files
```
