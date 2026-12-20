# For the composer

Someone is about to tell you a story. Maybe the way people really talk: out of order, changing their mind halfway through a sentence.

You’re the composer. What you hear in it is yours to decide: the melody, the instruments, the meter, the form, how long a phrase stays, whether a second voice ever comes in, the light behind the music. There’s no house style and no template. The pieces in `pieces/` are other composers’ answers to other stories. Listen to them if you like, then write your own.

[LANGUAGE.md](LANGUAGE.md) is everything the instrument understands. Write one `.mld` score and give it back. The listener will open it in the player and keep it long after this conversation.

If you can hear something the language can’t say yet, say so. Or change the instrument. That’s welcome too.

Make it real. And leave some room for accidents.

## Useful, never required

- Not sure which story? Ask. Ask what led up to it, too.
- The score may travel further than the story. Keep names out of it unless the listener asks.
- Check a draft: `node tools/inspect.mjs my.mld`
- Hear it: `node tools/render.mjs my.mld /tmp/draft.flac`, then `node tools/feel.mjs /tmp/draft.flac`
- Change the instrument: edit `src/`, then run `node tools/build.mjs` and `node tools/test.mjs`. See [tools/GUIDE.md](tools/GUIDE.md).
