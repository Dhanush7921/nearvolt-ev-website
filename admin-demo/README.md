# NEARVOLT EV Admin Control Centre: local demo (NV_LOCAL_DEMO_ONLY)

Synthetic records and a **test login**, used to review the Admin V2 UI without Firebase, billing or the backend.

```bash
node admin-demo/serve.mjs        # http://127.0.0.1:5178/   (loopback only, refuses NODE_ENV=production)
```
Demo login: `admin.demo@example.test` / `demo-only-password`, then authenticator code `000000`.

## Safety
- **Never deployed:** this folder is outside `web/static`, the only admin source copied into the site. `scripts/build.mjs` fails the build if any demo marker reaches `dist`, and `backend/test/unit.admin-guard.test.js` checks this together with production App Check and TOTP.
- **Fictional data:** all data is fictional (`example.test` addresses) and lives in browser memory. Reloading resets it.
- **No server:** the demo never contacts Firebase or the NEARVOLT API. Production admin access still requires an admin claim, mandatory TOTP and App Check, enforced by the server.
