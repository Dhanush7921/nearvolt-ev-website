# NEARVOLT EV Admin Control Centre V2.0

| | |
|---|---|
| Branch | `upgrade/v1.5-admin-control-centre` = V1.4 dual-role (`1b92b44`) + merge of `fix/admin-email-login` (`6b98538`) |
| Deployed | **No.** Not merged into `main`/`production/v1`; no billing, no production data, no host registration activation, no payment gateway |
| Cost | ₹0 |

## What's included
| Area | Status |
|---|---|
| Sign-in | Google **and** email/password (from `6b98538`), email verification, **mandatory TOTP**, App Check. The logic is unchanged and now isolated in `admin.js`. |
| Premium UI | Emerald sidebar console; light / dark / system theme (per-viewer); responsive down to 390 px; no HTML-injection sinks |
| Drivers & hosts | One row per UID with DRIVER/HOST mode pills; filter (drivers / hosts / both); disable and enable with reason |
| Host verification | Existing 9-item physical-inspection checklist; a new **socket-safety badge** mirroring the server gate; self-declaration shown per item |
| Requests & sessions | Request list and close; new **Live sessions** view (accepted/arrived/charging, refreshing every 30 s; PINs never shown) |
| EV catalogue | All 62 configurations with verified fields, "n/v" for unknowns, source links (read-only; changes go through the build script and an app release) |
| Image licences | New registry (`catalogueImages`). Approval is blocked unless commercial use is confirmed, the licence is recognised, and CC-BY attribution is present. One decision per record; audited. The app keeps illustrations until approved images ship in a reviewed build. |
| VOLT knowledge | All 114 records with sources and bundle status; new review records (`knowledgeReviews`: reviewed / needs review / retire proposed, with proposed wording); audited. Nothing changes in users' apps until a reviewed build. |
| Support, notifications, reports, audit, security, service areas, versions, Sheets | Existing endpoints in the new UI. Settings saves now need a confirmation. Sheets shows pending rows and duplicate keys. |
| Payments | Placeholder only, clearly **UNAVAILABLE**. No gateway, no collection, no payouts. |

**New backend endpoints** (under the existing `requireAdmin`: admin claim, MFA when `REQUIRE_ADMIN_MFA`, App Check per config):
- `GET/POST /admin/catalogue/images`
- `POST /admin/catalogue/images/:id/decision`
- `GET /admin/knowledge/reviews`, `PUT /admin/knowledge/reviews/:id`

**Bug fixes found by the browser smoke test:**
- The dialog title used an inline `style`, which the production CSP blocked.
- "Sign out" was unreadable on the header in the light theme.
- Data paths failed outside `/admin/`.

## Tests (actually run)
| Suite | Result |
|---|---|
| Backend (emulators) | **65/65**: earlier 58 + 3 admin-V2 integration (claim, MFA enforced, validation, approval rules, single decision, audit) + 4 release guards |
| Release guards | Demo never in the production build; `admin.js` keeps App Check, TOTP and the admin-claim checks with no demo path; demo server is loopback-only and refuses production; admin data byte-identical to the app assets |
| Production web build | `npm run build` passes; `dist/admin` has no demo files or markers |
| Headless Chrome (local demo) | All 17 sections render with data. Light, dark and 390 px mobile; no horizontal overflow, CSP, console or network errors (after the fixes above) |
| Not run | Real Firebase sign-in, TOTP and App Check (these need Identity Platform, which needs billing) |

## Local demo
```bash
git checkout upgrade/v1.5-admin-control-centre
node admin-demo/serve.mjs          # open http://127.0.0.1:5178/
```
Login: `admin.demo@example.test` / `demo-only-password`, then code `000000`. The data is synthetic and in-memory.

## Pending production requirements
1. **Firebase Identity Platform upgrade** (needs billing; TOTP is unavailable on Spark). Until then, production admin sign-in cannot complete the mandatory TOTP step, by design. Do not disable `REQUIRE_ADMIN_MFA`.
2. **App Check:** a reCAPTCHA Enterprise site key in `config.js` (`appCheckSiteKey`); enforcement validated at runtime.
3. **Admin claim** granted by the owner to verified staff accounts only (`backend/scripts/grant-admin.mjs`, run by the owner with service-account credentials).
4. **Deployment** (owner approval): the backend first (new endpoints are additive), then the web build.
5. **Image licences:** a process to export approved images into an app build; legal review of OEM press permissions.
6. **Payments:** gateway, KYC, tax and legal review before anything leaves "Unavailable".
