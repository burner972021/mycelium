import * as assert from 'assert';
import { graphSignature, nextWarmupDelay } from '../graph/refresh';

/** Drive the schedule with the node count each successive scan returns. */
function scansUntilSettled(counts: number[]): number {
  let attempt = 0;
  let previous: number | undefined;
  for (let scan = 0; ; scan++) {
    const count = counts[Math.min(scan, counts.length - 1)];
    const delay = nextWarmupDelay(attempt, count, count !== previous);
    previous = count;
    if (delay === undefined) {
      return scan + 1;
    }
    attempt++;
  }
}

suite('Rescan decisions', () => {
  test('retries quickly at first', () => {
    assert.strictEqual(nextWarmupDelay(0, 0, true), 250);
  });

  test('settles once the graph holds still for a longer wait', () => {
    assert.strictEqual(scansUntilSettled([40]), 4);
  });

  test('keeps going past a partial graph', () => {
    assert.strictEqual(scansUntilSettled([11, 11, 11, 275]), 5);
  });

  test('gives up eventually', () => {
    assert.strictEqual(scansUntilSettled([0]), 6);
  });

  test('signature ignores order but not content', () => {
    const a = { data: { id: 'a' } };
    const b = { data: { id: 'b' } };
    const sign = (nodes: object[], note = '') => graphSignature({ nodes, edges: [] }, note);
    assert.strictEqual(sign([a, b]), sign([b, a]));
    assert.notStrictEqual(sign([a, b]), sign([a]));
    assert.notStrictEqual(sign([a]), sign([a], 'showing first 1 of 2 files'));
  });
});
