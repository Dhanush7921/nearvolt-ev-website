import { createFilm, DURATION, type Options } from './film';

declare global {
  interface Window {
    __film: { init(o: Options): Promise<void>; still(t: number, fps: number): Promise<string>; range(from: number, to: number, fps: number, url: string): Promise<number> };
  }
}
let film: Awaited<ReturnType<typeof createFilm>>;
let opt: Options;
window.__film = {
  async init(o) {
    opt = o;
    await document.fonts.load('400 40px Manrope');
    film = await createFilm(document.querySelector('canvas')!, o, { car: '/car.glb', symbol: '/symbol.png' });
  },
  async still(t, fps) {
    film.render(t, 1 / fps, Math.round(t * fps));
    return film.canvas.toDataURL('image/png');
  },
  /** Renders frames [from, to) and posts each as raw RGBA. */
  async range(from, to, fps, url) {
    const t0 = performance.now();
    for (let f = from; f < to; f++) {
      film.render(f / fps, 1 / fps, f);
      const d = film.ctx.getImageData(0, 0, opt.width, opt.height);
      const r = await fetch(`${url}&f=${f}`, { method: 'POST', body: d.data });
      if (!r.ok) throw new Error(`frame ${f}: ${r.status}`);
    }
    return (performance.now() - t0) / (to - from);
  },
};
void DURATION;
