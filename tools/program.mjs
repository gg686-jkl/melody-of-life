// The public arrangements are deliberately narrow. This isn't a general
// anonymizer. Only exact, reviewed results may enter the distributed player.
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import L from '../src/language.js';

export const digest = text => createHash('sha256').update(text).digest('hex');

export function arrangement(source) {
  const input = source.replace(/\r\n/g, '\n');
  const lines = input.split('\n');
  const header = lines.filter(line => /^(melody|title|by|tempo|key|room|look|world|seed|players|wait): /.test(line));
  const start = lines.findIndex(line => line.startsWith('voice '));
  // The composer's drawing stays: shapes, colours and times. Its comments go, like every other comment.
  const drawn = lines.findIndex(line => /^picture:\s*\|?\s*$/.test(line)), picture = [];
  if (drawn >= 0) {
    picture.push('picture:');
    for (let i = drawn + 1; i < lines.length && (!lines[i].trim() || /^\s/.test(lines[i])); i++) {
      const line = L._internal.pictureComment(lines[i]).trim();
      if (line) picture.push('  ' + line);
    }
  }
  assert(start >= 0, 'Expected a reviewed arrangement with voice declarations');
  let section = 0;
  const music = lines.slice(start).filter(line => !/^\s*(#|\/\/)/.test(line)).map(line => {
    if (line.startsWith('scene ')) return line.replace(/^scene "[^"]*"/, 'scene "' + (++section) + '"');
    return line.replace(/"[^"]*" */g, '').trimEnd();
  });
  const score = [...header, ...picture, '', ...music].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  const before = L.compile(input), after = L.compile(score);
  const events = c => c.sounds.map(({ line, ...sound }) => sound);
  assert(!after.meta.story && !after.meta.notes && !after.meta.wish && !after.margins.length);
  assert.equal(after.duration, before.duration);
  const drawing = c => c.picture && c.picture.items.map(({ line, ...item }) => item);
  assert.deepEqual(drawing(after), drawing(before), 'Public arrangement changed the picture');
  assert.deepEqual(events(after), events(before), 'Public arrangement changed the music');
  return score;
}
