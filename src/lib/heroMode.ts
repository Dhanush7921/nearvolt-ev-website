// Decides, before anything 3D is downloaded, whether this device gets the WebGL hero or the light 2D scene.
import { isLite, prefersReducedMotion, setLite } from './prefs';

export type FallbackReason = 'forced' | 'reduced-motion' | 'no-webgl' | 'low-end' | 'slow' | 'load-failed';

const SLOW_KEY = 'nv-hero-slow';

/** 'gpu', 'software' (WebGL emulated on the CPU because the GPU is missing or blocked) or 'none'. */
let support: 'gpu' | 'software' | 'none' | undefined;
export const webglSupport = () => (support ??= probeWebgl()); // creating contexts is slow, so ask once
function probeWebgl(): 'gpu' | 'software' | 'none' {
  try {
    const open = (attrs?: WebGLContextAttributes) => {
      const c = document.createElement('canvas');
      return (c.getContext('webgl2', attrs) || c.getContext('webgl', attrs)) as WebGLRenderingContext | null;
    };
    // browsers cap the number of live contexts: hand each one back straight away
    const close = (gl: WebGLRenderingContext) => gl.getExtension('WEBGL_lose_context')?.loseContext();
    const strict = open({ failIfMajorPerformanceCaveat: true });
    const gl = strict || open();
    if (!gl) return 'none';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    close(gl);
    return !strict || /swiftshader|llvmpipe|software|basic render/i.test(name) ? 'software' : 'gpu';
  } catch {
    return 'none';
  }
}

/** Test hook: `?force3d` (or window.__force3d) skips the device checks, e.g. for browsers without a GPU. */
export const force3d = () => !!(window as unknown as { __force3d?: boolean }).__force3d || new URLSearchParams(location.search).has('force3d');

/** Light mode, or too little memory or too few cores for 3D. Browsers that hide the memory (Safari, Firefox) pass. */
function weak() {
  const { deviceMemory, hardwareConcurrency: cores = 0 } = navigator as Navigator & { deviceMemory?: number };
  return isLite() || (deviceMemory !== undefined && (deviceMemory <= 4 || (cores > 0 && cores < 4)));
}

/** Remembers for this browser session that 3D ran too slowly here. */
export function rememberSlow() {
  setLite();
  try {
    sessionStorage.setItem(SLOW_KEY, '1');
  } catch {
    /* storage unavailable: the check simply runs again next time */
  }
}
function wasSlow() {
  try {
    return sessionStorage.getItem(SLOW_KEY) === '1';
  } catch {
    return false;
  }
}

/** Why the 2D scene should be used, or null when the device can run the 3D hero. */
export function heroFallbackReason(): FallbackReason | null {
  if (new URLSearchParams(location.search).has('nowebgl')) return 'forced';
  if (prefersReducedMotion()) return 'reduced-motion';
  if (!force3d()) {
    if (wasSlow()) return setLite(), 'slow';
    if (weak()) return 'low-end';
  }
  const webgl = webglSupport();
  if (webgl === 'none') return 'no-webgl';
  if (webgl === 'software' && !force3d()) return setLite(), 'low-end';
  return null;
}

/** Runs `job` once the page has loaded and the browser is idle, so it never delays the first usable page. */
export function whenIdle(job: () => void) {
  let idle = 0;
  const hasIdle = typeof window.requestIdleCallback === 'function'; // not in Safari
  const queue = () => {
    idle = hasIdle ? window.requestIdleCallback(job, { timeout: 2000 }) : window.setTimeout(job, 200);
  };
  if (document.readyState === 'complete') queue();
  else window.addEventListener('load', queue, { once: true });
  return () => {
    window.removeEventListener('load', queue);
    if (hasIdle) window.cancelIdleCallback(idle);
    else window.clearTimeout(idle);
  };
}
