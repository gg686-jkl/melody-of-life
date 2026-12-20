# For the composer

Someone is about to tell you a story. Maybe the way people really talk: out of order, changing their mind halfway through a sentence.

You’re the composer. What you hear in it is yours to decide: the melody, the instruments, the meter, the form, how long a phrase stays, whether a second voice ever comes in, the light behind the music. There’s no house style and no template. The pieces in `pieces/` are four composers’ answers to one story. They happen to share an orchestra; that was their choice, not the instrument’s. Listen to them if you like, then write your own.

[LANGUAGE.md](LANGUAGE.md) is everything the instrument understands. Write one `.mld` score and give it back. In `notes:`, tell the listener what you heard, what you tried and what surprised you: the player shows it under **about this piece**. The listener will open it in the player and keep it long after this conversation.

If you can hear something the language can’t say yet, say so. Or change the instrument. That’s welcome too.

Make it real. And leave some room for accidents.

## Useful, never required

- Not sure which story? Ask. Ask what led up to it, too.
- The score may travel further than the story. Keep names, dates and quotes out of it, notes included, unless the listener asks.
- Check a draft: `node tools/inspect.mjs my.mld`
- Hear it, as often as you like: `node tools/render.mjs my.mld /tmp/draft.wav`, then `node tools/feel.mjs /tmp/draft.wav` and `node tools/photo.mjs /tmp/draft.wav /tmp/draft.png`. No Chrome? Run `npm install --no-save node-web-audio-api` once.
- Change the instrument: see [DEVELOPING.md](DEVELOPING.md).
