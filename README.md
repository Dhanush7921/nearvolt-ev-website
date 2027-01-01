# NEARVOLT EV website

Informational marketing website for **NEARVOLT EV**, a planned home EV charging marketplace for electric cars and bikes, starting in Visakhapatnam, Andhra Pradesh, India.
The site explains what the app is intended to do and collects early-access interest. It is not the app: people can create an account and a profile, but there is no booking, payment or live charger data.

## What is inside

- **Pages**: Home, How it works, For drivers, For charging hosts, Safety and trust, FAQ, Contact, Legal & credits, sign in, create account, dashboard (sign-in required, with a destination search that only opens Google Maps: no Maps SDK, key or stored text), plus static Privacy, Terms and Account deletion pages (`web/static/`).
- **Cinematic intro** (10 s, silent, once per browser session on the home page). A pre-rendered film in a layer under the navigation bar, requested only after the page has loaded; Skip, Esc, scrolling or opening a page ends it. Strong computers get 1080p60, phones and modest computers 720p60, low-end devices, data saver and slow networks a poster with a light CSS animation, reduced motion a still picture. Source: `scripts/film/intro`.
- **3D charging scene** (three.js): a licensed, logo-free concept car, an original charger, CCS2-style connector and inlet, a simulated cable, and a stylised electric scooter. The connector leaves the holster, the inlet door opens, the plug aligns and seats, latches, and charging starts (simulated). Scrolling moves the camera to the scooter, along the energy flow, and up over an illustrative discovery city with filterable pins.
- **Motion**: short entrances (0.32 s, transform and opacity) started by an IntersectionObserver (`src/motion/kinetic.ts`, `src/lib/reveal.ts`). `src/lib/scroll.ts` holds the shared passive scroll listener and sets `html.is-scrolling`; decorative loops and the 3D hero hold still while it is set. No loop is endless, and there are no blur filters or blend modes.
- **Glow**: still radial gradients and soft halos in the logo's green and blue (`src/styles/glow.css`, loaded last).
- **Light mode** (`data-lite` on `<html>`, set in `index.html` before the first paint): devices with 2 GB RAM or less, 2 cores or fewer, or 4 GB with 4 cores, plus Data Saver and 2G/3G connections, no GPU, or once scrolling or 3D has proved slow in the session. No film, no 3D, no entrances, fewer glow layers and shadows, solid surfaces. The layout and colours stay the same.
- **Pointer system**: glossy cursor, mint light, short trail, magnetic buttons, card tilt and reflections. Off on touch devices, with reduced motion, or via the footer switch.
- **Light and dark themes** from one token file (`src/styles/tokens.css`), persisted in `localStorage`.
- **Forms** for driver early access, host interest, partnerships and general enquiries, saved to Google Sheets through a Google Apps Script web app (`google-apps-script/`). There is no other backend. Until the script URL is set, every form shows a configuration warning and sends nothing.
- **Light 2D hero** (`src/sections/home/Hero2D.tsx`, `src/styles/hero2d.css`): an inline SVG scene (car, cable with energy pulses, location pins, battery) animated with CSS transforms and opacity. It replaces the 3D scene on low-end devices (4 GB RAM or less, fewer than 4 cores, Data Saver, no GPU, or light mode), without WebGL, when 3D fails to load, is not ready after 25 s or loses its context, and when 3D runs below about 24 FPS at its lowest resolution. With reduced motion it is static. It also fills the hero while 3D loads (the 3D code is requested only after the page has loaded and the browser is idle), and pauses off screen. The 3D scene pauses while the page scrolls and after 20 s without input. The rules are in `src/lib/heroMode.ts`, and are checked before any 3D file is downloaded.

## Project layout

```
src/
  brand/        final logo: symbol artwork and generated wordmark paths (scripts/assets/build_logo.py)
  components/   Nav, Footer, Intro, PointerSystem, RouteView, LeadForm, Logo, ...
  config/       site.ts (brand, pricing, Play Store, focus area), connectors.ts, legal.ts (owner details), routes.json
  lib/          router, theme, GSAP setup, preferences, lead submission
  motion/       entrance motion
  pages/        one file per page
  sections/home the cinematic stage and home sections
  styles/       tokens, base, components, home, pages
  three/        ChargingScene and its parts (car, charger, connector, cable, scooter, environment)
public/         model, brand SVGs, favicon
scripts/        build, dev server, preview server, asset tools
google-apps-script/  Apps Script connector for Google Sheets, with setup steps
web/static/     privacy, terms and account-deletion pages
tests/          tests for the Apps Script connector
```

## Run locally

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # outputs dist/
npm run preview    # serves dist/ like GitHub Pages, http://localhost:4173
npm test           # Apps Script connector against a simulated sheet
npm run verify     # browser checks of the built site (run the build first)
npm run verify:forms  # every form, end to end, against a simulated sheet
```

The build uses esbuild directly (the same compiler Vite uses) and follows Vite conventions: `VITE_*` variables, `import.meta.env.BASE_URL` and an `index.html` template. One HTML file is written per route so deep links work on GitHub Pages.

Useful URL flags for testing: `?nointro` skips the intro, `?intro=high|medium|lite|static` shows one version of it, `?nowebgl` forces the 2D hero, `?force3d` skips the device checks (browsers without a GPU).

## Configuration

No configuration value is stored in this repository. For local work, copy `.env.example` to `.env`. For the live site, add the names below on GitHub: **Settings → Secrets and variables → Actions**. All of them end up in the public website, so never use a private key. The ones marked Secret go there because Actions prints variables in its public log.

| Name | GitHub tab | Needed to publish | Purpose |
| --- | --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Secrets | Yes | Sign-in |
| `VITE_FIREBASE_AUTH_DOMAIN` | Secrets | Yes | Sign-in |
| `VITE_FIREBASE_PROJECT_ID` | Secrets | Yes | Sign-in |
| `VITE_FIREBASE_APP_ID` | Secrets | Yes | Sign-in |
| `GOOGLE_SHEETS_WEB_APP_URL` | Secrets | Yes | Apps Script web app URL for every form |
| `VITE_CONTACT_EMAIL` | Secrets | No | Public support email on the Contact, Legal and Account deletion pages |
| `VITE_GA_MEASUREMENT_ID` | Variables | No | Google Analytics 4 measurement ID (`G-…`). Unset: no analytics, no choice bar |
| `VITE_PLAY_STORE_LIVE` | Variables | No | `true` once the Google Play listing is public |
| `VITE_ENABLE_PHONE_AUTH` | Variables | No | Keep unset or `false`. `true` turns on mobile number sign-in |

### Google Analytics

`src/lib/analytics.ts` loads Google's tag only on `https://nearvoltev.com` and only after the visitor presses **Allow**. Events: `page_view`, `sign_up` (first saved profile, `role`), `login` (`method`), `early_access_signup` (`role`), `contact_submit` and `app_download_click` (`listing`). Never add form input, account details or a raw address to them. In Google Analytics, open **Admin → Data streams → (web stream)** and turn **Enhanced measurement** off: its "browser history events" option counts every page twice and sends raw addresses. Under **Admin → Data collection**, also turn off automatic collection of **user-provided data**, which looks for emails and phone numbers on the page. The website checks Google's script for both and does not run it while either is on. Test: `npm run verify:analytics`.

`BASE_PATH` is not a setting: the workflow always builds for `/`, because the site has its own domain.

A value that is empty or starts with `PLACEHOLDER` counts as not set. A local build then still works, with sign-in or the forms switched off, and prints the missing names. The publishing workflow stops instead and leaves the live site as it is. Values are never printed.

## Mobile number sign-in

Built with Firebase Phone Authentication and a visible reCAPTCHA, and switched off: without `VITE_ENABLE_PHONE_AUTH=true` the sign-in page says “Phone sign-in will be available soon.” Follow [docs/phone-sign-in-setup.md](docs/phone-sign-in-setup.md) before turning it on.

## Forms and Google Sheets

Follow [google-apps-script/README.md](google-apps-script/README.md). The script validates every field again, rejects the honeypot, requires consent, refuses passwords, one-time codes and card numbers, records a retry only once, limits the submission rate and neutralises spreadsheet formulas. It never returns sheet data.

## Public content rules

- Pricing: only the statements in `PRICING` (`src/config/site.ts`). This repository is public, so internal pricing calculations must be kept somewhere else.
- Planned areas in the dashboard selector: `src/config/locations.ts` is the only place to add, rename or remove one (names only, never stations, hosts or prices).
- Feature status: “In development” or “Planned” until a feature is verified.
- Owner details that are still missing stay `null` in `src/config/legal.ts` and are not shown on the site. Never publish placeholders, review notes or other internal text: `tests/public-text.test.mjs` checks the build for them.

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` builds and deploys on every push to `main`, so merging a pull request publishes the site. One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is built for `https://nearvoltev.com`.

The domain is written once, in `public/CNAME`. The build copies that file into `dist/` and takes the canonical and social-image addresses from it. GitHub ignores the file for sites published by a workflow, so the domain must also be set under **Settings → Pages → Custom domain**. While the two differ, the workflow stops and leaves the live site as it is.

## Assets and licences

See [ASSETS.md](ASSETS.md). The 3D car is CC BY 4.0 and credited on the Legal & credits page.

## Honest limitations

- The charger, connector and scooter are original stylised models; the car is a detailed concept-car model. None of them is a specific real product, and the scene is real-time rendering, not photography.
- The connection, charging percentage, map pins, app screens and estimates are simulations or examples and are labelled as such.
- 3D performance depends on the device; the renderer lowers its pixel ratio when frames are slow, pauses when off screen and uses a lighter quality level on phones.
