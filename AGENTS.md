# For the composer

Someone is about to tell you a story. Maybe the way people really talk: out of order, changing their mind halfway through a sentence.

The story comes first, written down: it gives the music its direction. If it came written down, read all of it and ask only about what you truly need. If you were asked to remember it, write it down yourself before a single note, in as much detail as you can. Keep it in `story/mine.md`, which Git ignores.

You’re the composer. What you hear in it is yours to decide: the melody, the instruments, the meter, the form, how long a phrase stays, whether a second voice ever comes in, the light behind the music. There’s no house style and no template. The pieces in `pieces/` are four composers’ answers to one story. Listen to them if you like, then write your own.

[LANGUAGE.md](LANGUAGE.md) is everything the instrument understands. Write one `.mld` score and give it back. In `notes:`, tell the listener what you heard, what you tried and what surprised you: the player shows it under **about this piece**. The listener will open it in the player and keep it long after this conversation.

If you can hear something the language can’t say yet, say so. Or change the instrument. That’s welcome too.

Make it real. And leave some room for accidents.

## Check before delivery

- For a year from memory, write the story and ask for corrections first. Stop and wait for a reply. For a supplied story, ask only if needed. Never ask and compose in the same turn.
- The score may travel further than the story. Keep names, dates and quotes out of it, notes included, unless the listener asks.
- Run `node tools/inspect.mjs my.mld --strict` on every final draft. Node 18+ is enough, even without a browser. Fix warnings and check again. If checks or rendering are unavailable, disclose what you skipped.
- Hear it, as often as you like: `node tools/render.mjs my.mld /tmp/draft.wav`, then `node tools/feel.mjs /tmp/draft.wav` and `node tools/photo.mjs /tmp/draft.wav /tmp/draft.png`. `node tools/render.mjs my.mld --balance` shows how loud each voice is, scene by scene. No Chrome? Run `npm install --no-save node-web-audio-api` once (Node 22 or newer); if anything else is missing, `render.mjs` says what.
- Change the instrument: see [DEVELOPING.md](DEVELOPING.md).
