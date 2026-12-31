import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as esbuild from 'esbuild';

const js = (await esbuild.build({ entryPoints: ['src/lib/introTier.ts'], bundle: true, write: false, format: 'esm', external: ['react'], platform: 'neutral' })).outputFiles[0].text;
const { tierFor } = await import(`data:text/javascript;base64,${Buffer.from(js.replace(/from "react"/g, `from "${import.meta.resolve('react')}"`)).toString('base64')}`);
const desktop = { reducedMotion: false, saveData: false, network: '4g', memory: 8, cores: 8, finePointer: true, webgl: 'gpu' };

test('The intro version follows the device', () => {
  const cases = [
    ['strong desktop', {}, 'high'],
    ['desktop browser that reports no memory', { memory: undefined, network: undefined, cores: 4 }, 'high'],
    ['strong phone', { finePointer: false }, 'medium'],
    ['iPhone', { finePointer: false, memory: undefined, network: undefined, cores: 4 }, 'medium'],
    ['4 GB laptop with 8 threads', { memory: 4 }, 'medium'],
    ['4 GB, 4 cores', { memory: 4, cores: 4 }, 'lite'],
    ['2 GB phone', { memory: 2, finePointer: false }, 'lite'],
    ['data saver', { saveData: true }, 'lite'],
    ['3G', { network: '3g' }, 'lite'],
    ['slow 2G', { network: 'slow-2g' }, 'lite'],
    ['no WebGL', { webgl: 'none' }, 'lite'],
    ['software WebGL', { webgl: 'software' }, 'lite'],
    ['reduced motion wins', { reducedMotion: true, saveData: true }, 'static'],
  ];
  for (const [name, facts, want] of cases) assert.equal(tierFor({ ...desktop, ...facts }), want, name);
});
