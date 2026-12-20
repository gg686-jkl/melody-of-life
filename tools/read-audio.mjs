// Shared PCM audio reader for CLI tools (zero-dep for PCM16 WAV; ffmpeg for FLAC/MP3/etc).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

export function readAudio(file) {
  let buf = fs.readFileSync(file);
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    buf = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'wav', '-acodec', 'pcm_s16le', '-'], {
      maxBuffer: 256 * 1024 * 1024,
    });
  }
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw Error('Use a FLAC, MP3, or PCM16 WAV audio file.');
  }
  let rate, n, data;
  for (let pos = 12; pos + 8 <= buf.length;) {
    const id = buf.toString('ascii', pos, pos + 4);
    const raw = buf.readUInt32LE(pos + 4);
    pos += 8;
    const bytes = raw === 0xffffffff ? buf.length - pos : raw;
    if (pos + bytes > buf.length) throw Error('Incomplete WAV data.');
    if (id === 'fmt ' && bytes >= 16) {
      if (buf.readUInt16LE(pos) !== 1 || buf.readUInt16LE(pos + 14) !== 16) throw Error('Use PCM16 audio.');
      n = buf.readUInt16LE(pos + 2);
      rate = buf.readUInt32LE(pos + 4);
    }
    if (id === 'data') data = buf.subarray(pos, pos + bytes);
    pos += bytes + (bytes % 2);
  }
  if (!data || ![1, 2].includes(n) || !(rate >= 8000)) throw Error('Expected mono or stereo PCM16 audio.');
  const length = Math.floor(data.length / (2 * n));
  const channels = Array.from({ length: n }, () => new Float32Array(length));
  const mono = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (let c = 0; c < n; c++) {
      const v = data.readInt16LE((i * n + c) * 2) / 32768;
      channels[c][i] = v;
      sum += v;
    }
    mono[i] = sum / n;
  }
  return {
    numberOfChannels: n,
    channels,
    mono,
    length,
    sampleRate: rate,
    duration: length / rate,
    getChannelData: (c) => channels[c],
  };
}
