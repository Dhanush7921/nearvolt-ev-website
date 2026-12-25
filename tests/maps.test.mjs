import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const code = transformSync(fs.readFileSync(new URL('../src/lib/maps.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
const { readDestination, MAX_DESTINATION } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
const BASE = 'https://www.google.com/maps/search/?api=1&query=';

for (const [input, encoded] of [
  ['RK Beach, Visakhapatnam', 'RK%20Beach%2C%20Visakhapatnam'],
  ['Visakhapatnam Airport', 'Visakhapatnam%20Airport'],
  ['1 Beach Road, Visakhapatnam', '1%20Beach%20Road%2C%20Visakhapatnam'],
  ['Café & Bar #5, 50% off? a+b=c / విశాఖపట్నం', `Caf%C3%A9%20%26%20Bar%20%235%2C%2050%25%20off%3F%20a%2Bb%3Dc%20%2F%20${encodeURIComponent('విశాఖపట్నం')}`],
  ['  RK Beach  ', 'RK%20Beach'],
  ['"><script>alert(1)</script>', '%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E'],
])
  test(`Google Maps address: ${input}`, () => {
    const r = readDestination(input);
    assert.equal(r.url, BASE + encoded);
    assert.equal(r.text, input.trim());
    const u = new URL(r.url);
    assert.equal(u.searchParams.get('query'), input.trim());
    assert.deepEqual([...u.searchParams.keys()], ['api', 'query']);
    assert.equal(u.hash, '');
  });

test('Destination: empty, too long and broken text are refused', () => {
  for (const empty of ['', '   ', '\n\t']) assert.deepEqual(readDestination(empty), { ok: false, error: 'Enter a destination.' });
  assert.equal(readDestination('a'.repeat(MAX_DESTINATION)).ok, true);
  assert.equal(readDestination('a'.repeat(MAX_DESTINATION + 1)).ok, false);
  assert.equal(readDestination('a'.repeat(1_000_000)).ok, false);
  assert.equal(readDestination('Beach \ud83d').ok, false);
});
