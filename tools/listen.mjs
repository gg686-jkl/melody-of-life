import ear from '../src/ear.js';
import returns from '../src/returns.js';
import { readAudio } from './read-audio.mjs';
const { HZ, AFTER, scan, report, describe, recall } = ear;

const usage = `node tools/listen.mjs recording.flac|mp3|wav [--pause [after] | --reveal time | --reply time | --until time]
Times are seconds or m:ss. Use --pause first for a pass that stops on recognition.
Use --reveal with the printed time to see what followed. --reply prints a playable .mld. No flags prints a full Markdown report.`;

function seconds(v) {
  if (!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(v)) throw Error(usage);
  return v.split(':').reduce((t, n) => t * 60 + Number(n), 0);
}

function main([file, mode, value, extra]) {
  if (file === '--help') return console.log(usage);
  if (!file || extra || ![undefined, '--pause', '--until', '--reveal', '--reply'].includes(mode)) throw Error(usage);
  const audio = readAudio(file);
  if (mode === '--reveal' || mode === '--reply') {
    const at = Math.floor(seconds(value) * HZ);
    const { frames } = scan(audio, { until: (at + AFTER) / HZ });
    if (at >= frames.length) throw Error('Nothing follows that time in this recording.');
    const m = recall(frames, at);
    if (!m || m.match < ear.MIN_MATCH) throw Error('No close return at that time. Use a pause time.');
    if (mode === '--reply') {
      if (at + AFTER > frames.length) throw Error('A reply needs three seconds after the pause.');
      process.stdout.write(returns.reply(returns.snapshot(frames, m)));
    } else console.log(describe(frames, m, true));
    return;
  }
  const options = {};
  if (mode === '--pause') options.pauseAfter = seconds(value ?? '0');
  if (mode === '--until') options.until = seconds(value);
  const result = scan(audio, options);
  if (mode === '--pause' && !result.pause) return console.log('No close return found after that point.');
  process.stdout.write(report(result));
}
try { main(process.argv.slice(2)); }
catch (e) { console.error(e.message); process.exitCode = 1; }
