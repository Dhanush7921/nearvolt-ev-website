// Picks how the intro is shown on this device. Decided once, before any video is requested.
import { webglSupport } from './heroMode';
import { hasFinePointer, prefersReducedMotion } from './prefs';

/** high: 1080p60 film, medium: 720p60 film, lite: poster with a light CSS animation, static: poster only. */
export type IntroTier = 'high' | 'medium' | 'lite' | 'static';
export type DeviceFacts = {
  reducedMotion: boolean;
  saveData: boolean;
  network?: string; // navigator.connection.effectiveType
  memory?: number; // GB, Chromium only
  cores: number;
  finePointer: boolean;
  webgl: 'gpu' | 'software' | 'none';
};

export function tierFor(d: DeviceFacts): IntroTier {
  if (d.reducedMotion) return 'static';
  if (d.saveData || /(^|-)[23]g$/.test(d.network || '')) return 'lite';
  // no working GPU usually means that video is decoded on the processor too
  if (d.webgl !== 'gpu') return 'lite';
  // Safari and Firefox do not report memory, and Safari under-reports cores, so only a single core counts there
  if (d.memory === undefined ? d.cores === 1 : d.memory <= 2 || (d.cores > 0 && d.cores <= 2)) return 'lite';
  if (d.memory !== undefined && d.memory <= 4 && d.cores > 0 && d.cores <= 4) return 'lite';
  if (!d.finePointer || (d.memory ?? 8) < 8 || (d.cores > 0 && d.cores < 4)) return 'medium';
  return 'high';
}

type Nav = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };

/** Test hook: `?intro=high|medium|lite|static` shows one version on any device. */
export function introTier(): IntroTier {
  const forced = new URLSearchParams(window.location.search).get('intro');
  if (forced === 'high' || forced === 'medium' || forced === 'lite' || forced === 'static') return forced;
  const nav = navigator as Nav;
  if (prefersReducedMotion()) return 'static';
  return tierFor({
    reducedMotion: false,
    saveData: !!nav.connection?.saveData,
    network: nav.connection?.effectiveType,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency || 0,
    finePointer: hasFinePointer(),
    webgl: webglSupport(),
  });
}

/** False when the browser says it cannot play the 1080p60 file smoothly. Unknown counts as yes. */
export async function plays1080p60(): Promise<boolean> {
  try {
    const info = await navigator.mediaCapabilities.decodingInfo({
      type: 'file',
      video: { contentType: 'video/mp4; codecs="avc1.64002a"', width: 1920, height: 1080, bitrate: 5_000_000, framerate: 60 },
    });
    return !info.supported || info.smooth;
  } catch {
    return true;
  }
}
