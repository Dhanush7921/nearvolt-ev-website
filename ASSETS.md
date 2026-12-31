# Asset manifest

Every third-party or generated asset shipped with the NEARVOLT EV website, with its licence and what was changed.

| Asset | Path | Source | Licence | Notes |
| --- | --- | --- | --- | --- |
| Electric car 3D model | `public/models/ev-concept.glb` | “Car Concept” from the Khronos [glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), © 2024 Darmstadt Graphics Group GmbH, artist Eric Chadwick; based on a public-domain (CC0) model by Unity Fan | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Modified by `scripts/assets/prepare_car.py`: Khronos and 3D Commerce logos removed (logos are excluded from the licence), licence plate, wipers, engine, pedals and floor parts removed, paint and trim recoloured to the brand palette, tyre sidewall texture replaced, material variants dropped, textures recompressed, geometry quantised (11.8 MB → 4.6 MB). Attribution is shown on the Legal & credits page. It is a detailed PBR model rendered in real time; it is a concept car, not a specific production EV. |
| Charging station | generated in `src/three/charger.ts` | Original | Project | Stylised procedural model, not photorealistic. |
| Charging connector, inlet, cable | `src/three/connector.ts`, `src/three/cable.ts` | Original | Project | Procedural CCS2-style connector and inlet (simplified geometry), Verlet-simulated cable. |
| Electric scooter | `src/three/scooter.ts` | Original | Project | Stylised procedural model, not a production scooter and not photorealistic. |
| Environment (floor, hills, city blocks, routes, pins) | `src/three/environment.ts` | Original | Project | Procedural. Lighting uses three.js `RoomEnvironment` (MIT). |
| NEARVOLT EV logo, symbol, favicon, app icon, link preview | `src/brand/*`, `public/brand/*`, `public/favicon.svg` | Final logo artwork supplied by the project owner (24 December 2026). `src/brand/symbol-master.png` is its transparent cut-out; `scripts/assets/build_logo.py` makes the other files | Project (designer credit and trademark status to be confirmed by the owner) | Symbol unchanged. Wordmark letters outlined from Manrope Bold (SIL OFL 1.1, outlining permitted), which matches the supplied wordmark. |
| Manrope font | `src/assets/fonts/manrope-var.woff2`, `manrope-rupee.woff2`, `manrope-outline.woff2` | [Manrope](https://github.com/googlefonts/manrope) via Fontsource | [SIL OFL 1.1](src/assets/fonts/MANROPE-OFL.txt) | Latin subset, plus ₹ in its own small file and ExtraBold capitals with merged contours for outlined text. |
| Instrument Sans font | `src/assets/fonts/instrument-sans-var.woff` | Google Fonts | [SIL OFL 1.1](src/assets/fonts/INSTRUMENT-SANS-OFL.txt) | Subset to Latin. |
| Cinematic intro film | `public/media/intro-*` | Original 3D film, rendered from `scripts/film/intro` on 31 December 2026; logo pixels from `src/brand/symbol-master.png` | Project | Includes the “Car Concept” model credited above and the Manrope font (SIL Open Font License). |
| Still picture from the earlier “Home Plug” film | `public/media/home-plug-poster-land.jpg` | Backgrounds on the sign-in and contact pages | Project | Includes the “Car Concept” model credited above. |
| Interface icons | `src/components/icons.generated.ts` | [Lucide](https://lucide.dev) | [ISC](src/components/LUCIDE-LICENSE.txt) | Inlined subset. |
| Store glyphs | `src/components/StoreCards.tsx` | Original | Project | Generic play and phone glyphs. Official Google Play / App Store badges are not used; add them only with the stores' badge guidelines once the apps are published. |

Libraries: React (MIT), three.js (MIT), GSAP 3 (standard “no charge” GSAP licence, all plugins free since 3.13), esbuild (MIT), TypeScript (Apache-2.0).

Design references (videos, images, earlier website ZIP) supplied by the project owner are kept in `design-references/` for local design work only. They are git-ignored and not published or embedded in the site.
