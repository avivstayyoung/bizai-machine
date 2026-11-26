// The machine must run under an init that reaps orphans (26.11.2026).
// With node as PID 1 the zombies piled up to the process limit and the
// machine restarted mid-work several times a day. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const df = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');

test('🔴 PID 1 is tini, so orphaned processes are reaped', () => {
  // Mutation: ENTRYPOINT ["/app/entrypoint.sh"] -> red.
  const ep = df.match(/^ENTRYPOINT\s+(\[.*\])\s*$/m);
  assert.ok(ep, 'an ENTRYPOINT in exec form');
  const argv = JSON.parse(ep[1]);
  assert.equal(argv[0], '/usr/bin/tini');
  assert.equal(argv[1], '--');
  assert.equal(argv[2], '/app/entrypoint.sh');
});

test('tini is installed in the image', () => {
  // Mutation: drop "tini" from apt-get install -> red.
  assert.match(df, /apt-get install[^&]*\btini\b/);
});
