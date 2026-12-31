// The logo layer: always the supplied artwork (symbol pixels, Manrope outlines at the artwork's positions), never regenerated.
import { EV, WORD } from '../../../src/brand/brandPaths';
import { clamp, mix, smooth } from './layout';

// positions measured in the supplied 1600x1200 logo file
const ART = { cx: 803.5, sym: { x: 554, y: 180, w: 494, h: 591 }, word: { x: 338, w: 932, base: 933 }, tag: { x: 350, w: 900, base: 1022 }, top: 180, bottom: 1023 };
const TAG = 'EMERGENCY EV CHARGING, CLOSER TO YOU.';
// the lightning bolt inside the symbol, in symbol space (0..1), traced on the artwork
const BOLT = [[0.6407, 0.226], [0.5321, 0.432], [0.7431, 0.4295], [0.7543, 0.445], [0.362, 0.758], [0.5284, 0.5195], [0.312, 0.52], [0.3135, 0.512]];
const word = WORD.map((g) => new Path2D(g.d));
const ev = EV.map((g) => new Path2D(g.d));
const WORD_W = 257.01;

type Env = { W: number; H: number; portrait: boolean; high: boolean; symbol: HTMLImageElement; pulse: readonly [number, number]; tip: readonly [number, number] };
let layer: HTMLCanvasElement | null = null;

const outExpo = (u: number) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * u) * (1 - u * 0.0));
const io = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

function boltPath(x: number, y: number, w: number, h: number) {
  const p = new Path2D();
  BOLT.forEach(([u, v], i) => (i ? p.lineTo(x + u * w, y + v * h) : p.moveTo(x + u * w, y + v * h)));
  p.closePath();
  return p;
}
function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) {
  if (a <= 0.002) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, `rgba(${rgb},${(a * Math.pow(1 - i / 10, 2.4)).toFixed(4)})`);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}

/** The symbol's own opening, between the blue tip and the plug: the sweep starts and ends there, so no edge is cut. */
const GAP = -0.5;
/** Symbol uncovered by a sweep of energy round the pin. */
function symbolReveal(g: CanvasRenderingContext2D, e: Env, x: number, y: number, w: number, h: number, k: number, boltK: number, alpha: number) {
  layer ||= document.createElement('canvas');
  const pad = Math.ceil(w * 0.05);
  const lw = Math.ceil(w) + pad * 2, lh = Math.ceil(h) + pad * 2;
  if (layer.width !== lw || layer.height !== lh) {
    layer.width = lw;
    layer.height = lh;
  }
  const c = layer.getContext('2d')!;
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  c.clearRect(0, 0, lw, lh);
  // mask: a soft-edged wedge around the pin's centre
  if (k > 0) {
    const cx = pad + w * 0.5, cy = pad + h * 0.44;
    const start = GAP;
    const soft = 0.1;
    const kk = k * (1 + soft);
    const gr = c.createConicGradient(start, cx, cy);
    if (k >= 1) c.fillStyle = '#fff';
    else {
      gr.addColorStop(0, '#fff');
      gr.addColorStop(clamp(kk - soft), '#fff');
      gr.addColorStop(clamp(kk), 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr;
    }
    c.fillRect(0, 0, lw, lh);
  }
  if (boltK > 0) {
    c.globalAlpha = boltK;
    c.fillStyle = '#fff';
    c.fill(boltPath(pad, pad, w, h));
    c.globalAlpha = 1;
  }
  c.globalCompositeOperation = 'source-in';
  c.imageSmoothingQuality = 'high';
  c.drawImage(e.symbol, pad, pad, w, h);
  g.save();
  g.globalAlpha = alpha;
  g.drawImage(layer, x - pad, y - pad);
  g.restore();
  // the spark at the leading edge of the sweep
  if (k > 0 && k < 1) {
    const a = GAP + k * Math.PI * 2;
    const rr = [w * 0.44, h * (Math.sin(a) > 0 ? 0.52 : 0.4)];
    const s = Math.sin(Math.PI * k);
    glow(g, x + w * 0.5 + Math.cos(a) * rr[0], y + h * 0.44 + Math.sin(a) * rr[1], w * 0.26, '120,255,205', 0.55 * s * alpha);
  }
}

export function drawBrand(g: CanvasRenderingContext2D, t: number, e: Env) {
  const { W, H } = e;
  const S = e.portrait ? (W * 0.8) / ART.word.w : (H * 0.62) / (ART.bottom - ART.top);
  const ox = W / 2 - ART.cx * S;
  const oy = H * (e.portrait ? 0.47 : 0.495) - ((ART.top + ART.bottom) / 2) * S;
  const sx = ox + ART.sym.x * S, sy = oy + ART.sym.y * S, sw = ART.sym.w * S, sh = ART.sym.h * S;

  // ---- scene 1: the pulse, the bolt, then the symbol --------------------------------
  if (t < 2.75) {
    const breathe = 0.5 + 0.5 * Math.sin((t / 1.1) * Math.PI - 0.5);
    const lift = smooth(clamp(t / 0.55));
    const out = smooth(clamp((t - 1.5) / 0.45)); // symbol leaves, the bolt becomes the pulse on the road
    const fly = io(clamp((t - 1.6) / 0.85));
    const z = 1 + 0.035 * clamp(t / 1.8);
    const w = sw * 1.12 * z, h = sh * 1.12 * z;
    const cx = W / 2, cy = H / 2;
    const x = cx - w / 2, y = cy - h * 0.49;
    const bx = x + w * 0.53, by = y + h * 0.48;
    glow(g, bx, by, h * mix(0.55, 1.15, lift), '18,170,120', (0.26 + 0.12 * breathe) * (1 - out));
    glow(g, bx + w * 0.12, by + h * 0.1, h * 0.8, '20,110,210', 0.2 * lift * (1 - out));
    // one soft ring of energy leaves the bolt
    const ru = clamp((t - 0.1) / 1.5);
    if (ru > 0 && ru < 1) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const r = h * mix(0.2, 1.5, outExpo(ru) * 0.6 + ru * 0.4);
      const lw = h * 0.09;
      const gr = g.createRadialGradient(bx, by, Math.max(0, r - lw), bx, by, r + lw);
      gr.addColorStop(0, 'rgba(40,220,170,0)');
      gr.addColorStop(0.5, `rgba(60,210,190,${0.2 * (1 - ru) ** 1.5})`);
      gr.addColorStop(1, 'rgba(40,140,230,0)');
      g.fillStyle = gr;
      g.fillRect(bx - r - lw, by - r - lw, 2 * (r + lw), 2 * (r + lw));
      g.restore();
    }
    if (out < 1) symbolReveal(g, e, x, y, w, h, io(clamp((t - 0.35) / 0.9)), 1, 1 - out);
    // a light bolt-shaped glow that shrinks onto the road
    const bf = clamp((t - 1.5) / 0.2) * (1 - smooth(clamp((t - 2.45) / 0.3)));
    if (bf > 0) {
      const px = mix(bx, e.pulse[0], fly), py = mix(by, e.pulse[1], fly);
      const k = mix(1, 0.06, fly);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = bf * mix(0.35, 0.95, fly);
      g.translate(px, py);
      g.scale(k, k);
      g.fillStyle = '#7dffd0';
      g.fill(boltPath(-w * 0.53, -h * 0.48, w, h));
      g.restore();
      glow(g, px, py, h * mix(0.5, 0.09, fly), '90,255,200', 0.5 * bf);
    }
  }

  // ---- scene 5: the network resolves into the logo -----------------------------------
  const T0 = 7.3;
  if (t > T0) {
    const tipX = sx + sw * 0.466, tipY = sy + sh;
    const back = smooth(clamp((t - T0) / 0.9));
    glow(g, W / 2, sy + sh * 0.5, sh * 1.35, '14,130,100', 0.2 * back);
    glow(g, W / 2 + sw * 0.4, sy + sh * 0.7, sh * 1.1, '18,95,190', 0.14 * back);
    // light gathers at the charging point and becomes the tip of the pin
    const gx = mix(e.tip[0], tipX, smooth(clamp((t - T0) / 0.7))), gy = mix(e.tip[1], tipY, smooth(clamp((t - T0) / 0.7)));
    glow(g, gx, gy, sh * 0.3, '110,255,205', 0.75 * smooth(clamp((t - T0) / 0.25)) * (1 - smooth(clamp((t - 7.8) / 0.55))));
    const k = io(clamp((t - 7.5) / 0.75));
    symbolReveal(g, e, sx, sy, sw, sh, k, smooth(clamp((t - 7.45) / 0.4)), 1);
    // wordmark: rises a little and fades in, left to right
    const ws = (ART.word.w * S) / WORD_W;
    const all = [...word.map((p) => ({ p, c: '#F4FBF8' })), ...ev.map((p) => ({ p, c: '#58B0F5' }))];
    all.forEach(({ p, c }, i) => {
      const u = clamp((t - 7.62 - i * 0.03) / 0.42);
      if (u <= 0) return;
      const q = 1 - (1 - u) ** 3;
      g.save();
      g.globalAlpha = smooth(u);
      g.translate(ox + ART.word.x * S, oy + ART.word.base * S + (1 - q) * 26 * S);
      g.scale(ws, ws);
      g.fillStyle = c;
      g.fill(p);
      g.restore();
    });
    // tagline
    const u = smooth(clamp((t - 7.95) / 0.4));
    if (u > 0) {
      g.save();
      g.globalAlpha = u;
      g.fillStyle = '#A9D6C8';
      const size = 40.5 * S;
      g.font = `400 ${size}px Manrope`;
      g.letterSpacing = '0px';
      const natural = g.measureText(TAG).width;
      g.letterSpacing = `${(ART.tag.w * S - natural) / (TAG.length - 1)}px`;
      g.textBaseline = 'alphabetic';
      g.fillText(TAG, ox + ART.tag.x * S, oy + ART.tag.base * S);
      g.restore();
    }
  }
}
