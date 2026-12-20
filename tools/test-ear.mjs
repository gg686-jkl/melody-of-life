// node tools/test-ear.mjs
import assert from 'node:assert/strict';
import ear from '../src/ear.js';

const sr = 16000;
function recording(hz, opposite = false) {
  const samples = Float32Array.from({ length: sr * hz.length }, (_, i) =>
    0.25 * Math.sin(2 * Math.PI * hz[Math.floor(i / sr)] * (i % sr) / sr));
  const other = opposite && samples.map(x => -x);
  return { length: samples.length, sampleRate: sr, numberOfChannels: opposite ? 2 : 1,
    getChannelData: channel => channel ? other : samples };
}
const call = [440, 330, 523, 392, 247];
const first = [660, 494, 370];
const prefix = [...call, ...first, ...call];
const repeated = recording([...prefix, ...first]);
const changed = recording([...prefix, 196, 294, 165]);
const a = ear.scan(repeated, { pauseAfter: 0 });
const b = ear.scan(changed, { pauseAfter: 0 });
assert.equal(a.pause.at / ear.HZ, 13);
assert.equal(a.pause.old / ear.HZ, 5);
assert.deepEqual(a, b);
assert.equal(ear.report(a), ear.report(b));
assert.ok(!ear.report(a).includes('What followed this time'));
assert.equal(ear.compare(a.frames, a.pause), null);
assert.ok(ear.compare(ear.scan(repeated).frames, a.pause) > 0.99);
assert.ok(ear.compare(ear.scan(changed).frames, b.pause) < 0.2);
assert.equal(ear.scan(changed, { until: 2.25 }).frames.length, 9);
assert.equal(ear.scan(recording(Array(20).fill(0))).encounters.length, 0);
const stereo = ear.scan(recording([440], true));
assert.equal(stereo.frames[0].peak, 69);
assert.ok(Math.abs(stereo.frames[0].db + 15.05) < 0.1);
assert.equal(ear.time(257), '1:04.25');
console.log('Listening tests passed.');

// A live pass announces the earlier ending, then waits for all three
// seconds of the new one. A different future may change the reply only.
const R = (await import('../src/returns.js')).default;
const L = (await import('../src/language.js')).default;
function perform(audio) {
  const live = new R.Listener();
  live.reset(12);
  const frames = ear.scan(audio).frames;
  let prediction, result;
  for (let i = 0; i < frames.length; i++) {
    result = live.push(frames[i]);
    if (i === a.pause.at - 1) prediction = live.expectation();
    if (i + 1 < frames.length) assert.equal(result, undefined);
  }
  assert.equal(live.expectation(), null);
  assert.equal(prediction.at, 25);
  assert.equal(prediction.old, 17);
  assert.match(prediction.expected, /^0:17.00/);
  assert.equal(prediction.expected, R.describe(result).expected);
  assert.match(R.describe(result).actual, /^0:25.00/);
  const score = R.reply(result);
  assert.deepEqual(L.compile(score).warnings, []);
  assert.equal(score, R.reply(result));
  live.reset(100);
  assert.equal(live.frames.length, 0);
  return { prediction, score };
}
const same = perform(repeated), different = perform(changed);
assert.deepEqual(same.prediction, different.prediction);
assert.notEqual(same.score, different.score);

// Across the rolling history boundary, an outstanding prediction keeps
// its correct absolute time and both complete excerpts.
const live = new R.Listener();
const quiet = ear.scan(recording([0])).frames[0];
for (let i = 0; i < ear.MEMORY; i++) live.push(quiet);
const all = ear.scan(changed).frames;
const expected = ear.scan(recording([0,0,...prefix,196,294,165]), {pauseAfter:0}).pause;
let m;
for (const f of all) m = live.push(f) || m;
assert.equal(m.at, ear.MEMORY - 2 * ear.HZ + expected.at);
assert.equal(m.old, ear.MEMORY - 2 * ear.HZ + expected.old);
assert.equal(m.now[ear.BEFORE], all[m.at-ear.MEMORY]);
assert.equal(m.earlier.length, ear.BEFORE + ear.AFTER);
assert.equal(m.now.length, m.earlier.length);
assert.ok(live.frames.length <= ear.MEMORY + ear.BEFORE + ear.AFTER);
console.log('Live memory and reply tests passed.');
