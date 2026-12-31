# NEARVOLT EV cinematic intro: editable source

A 10 s film, rendered offline from code. No GPU and no paid service is needed: Three.js draws every frame in headless Chromium, ffmpeg encodes them.

| File | What it holds |
| --- | --- |
| `film.ts` | Scenes, timeline, car path, camera, lights, reflections, motion blur |
| `layout.ts` | Route and road pattern (inspired by Visakhapatnam, not a map) |
| `shaders.ts` | Road, sea, city, sky, colour grade |
| `brand.ts` | The supplied logo and the tagline, placed as in the supplied artwork |
| `render.mjs` | Renders stills or the film. Every size and frame rate is a real render, not an upscale |
| `encode.sh` | Turns the renders into the website files and posters |

```bash
# one picture, to check a change
node scripts/film/intro/render.mjs still out.png --t=5 --size=1280x720 --samples=4
# the renders behind the website files, and the 4K 90 FPS master (long; resumes where it stopped)
R="node scripts/film/intro/render.mjs film"
$R work/web1080.mkv --size=1920x1080 --fps=60 --samples=4 --workers=3 --chunk=20
$R work/med720.mkv --size=1280x720 --fps=60 --samples=3 --quality=medium --workers=3 --chunk=20
$R work/port720.mkv --size=720x1280 --fps=60 --samples=3 --quality=medium --workers=3 --chunk=20
$R work/master4k.mkv --size=3840x2160 --fps=90 --samples=3 --workers=2 --chunk=15
sh scripts/film/intro/encode.sh work
```

`--quality=medium` uses less glow, smaller reflections and simpler light. The film has no sound, no figures, no host names and no availability.
The car is the “Car Concept” model credited in `ASSETS.md`. `Manrope.ttf` is under the SIL Open Font License.
