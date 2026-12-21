# Melody of Life · Composer’s Guide

Listen to the story before you choose a sound. What happened earlier that makes this moment matter? If you need to know more, ask the listener. What would you hear differently if the story changed?

Everything is yours to compose, right down to what happens behind the tune. The rhythm, bass, harmony and space between notes can carry as much of the story as the melody. There might be no accompaniment at all. You’re free to choose the instruments, tempo, meter, form and length. You can also draw the picture behind the music, and it is kept in the same file.

The examples teach the notation. Start your piece from the listener’s story. There’s no house style.

## Working with the listener

**The story comes first, written down.** Use only the context the listener chose to share. Keep the source private and separate from the score. Never overwrite it.

- **A year from memory.** First reply only: write down what stayed from their year — its mood, turning points, recurring threads, and contrasts — not a chronological log. Ask 1–3 questions about feeling, weight, or what was left unsaid; never ask to verify dates, exact order, or trivia. If you remember nothing, ask for a story. Stop and wait. No music or draft score in this turn.
- **A written story.** Read it all. Compose directly if you have enough. If a missing detail matters, ask and end the turn. Never ask and deliver a score together.
- **After the reply.** A correction, confirmation or permission such as “Feel free to imagine” lets you proceed. Don’t restart the interview. Invent music freely. Keep imagined events distinct from remembered facts.

## Prepare the instrument

If this guide was pasted in full, use it directly. If it arrived after a clarification, continue from the answer you already have. The guide is the notation reference, not the instrument. Once the story is ready, follow this order.

1. **With a terminal**, check the actual environment. If you already have a checkout with `tools/audition.mjs` and the sample banks, use it and go directly to the audition. Otherwise, when permitted, try a shallow clone in a fresh working directory. A failed browser request says nothing about terminal access. Respect explicit network restrictions.

```sh
node --version
git clone --depth 1 https://github.com/gg686-jkl/melody-of-life.git
cd melody-of-life
```

2. **Only if Git is missing, cloning fails or the checkout lacks the tools**, get the same instrument from Pages if permitted. Use a fresh directory. Check the download and extraction before proceeding. If both retrieval methods fail, report the errors and continue at step 3. This package includes the renderer and recordings.

```sh
curl -fSL --retry 2 --max-time 120 https://gg686-jkl.github.io/melody-of-life/composer.tar.gz -o composer.tar.gz
tar -xzf composer.tar.gz
cd melody-composer
```

3. **Only if no terminal, no usable Node runtime or neither download worked**, use the browser player if you can operate it and the listener permits it. Load the score and try playback. Otherwise review the score by hand and report exactly what went untested. Never send the story to a search engine or include it in requests for tools.

## Audition every draft

Save the score outside tracked files. From the folder containing `tools/`, run this command with the actual path to the score. Node 18 can render with Chrome. A headless environment, missing desktop or failed web fetch is never a reason to skip this command.

```sh
node tools/audition.mjs draft.mld
```

For fast early iterations, add `--quick` to skip `lead.wav`, `backing.wav` and `balance.txt` (one render only, keeping the audio/image reports), or `--no-stems` to skip only the stems while keeping `balance.txt`. Open-ended pieces audition the first `2:00.00` by default (pass `--to <time>` to change the window; the score itself plays endlessly). Run the full command above before final delivery.

This checks the score first, looks for Chrome, Chromium or Edge to render a WAV, then tries the Node audio engine if necessary. It prints live progress as each stage starts and finishes, runs independent analyses and 22.05 kHz masking stems concurrently (keeping `draft.wav` at 44.1 kHz), and prints the temporary folder for this run. Read the results.

- **Exit 1 — inspection failed.** Read the line warnings, fix them and rerun. Check scene lengths, rests, pitch range hints and the beats where voices meet. A score error tells you nothing about audio availability.

The first line of `inspect.txt` counts warnings, range hints and silence hints, so a clean `0 warnings` still tells you when `~` hints follow. A range hint on an echoed note names the written note and the echo that moved it. If any part uses chance (`wander`, `vary`, `{ | }`, `?`, or `echo` with `keep`), `inspect.txt` ends with **chance, as seed N rolled it**: the notes this seed actually chose, scene by scene. Read it to judge whether the accident is worth keeping; change `seed:` for another take.
- **Exit 2 — both renders failed.** Inspect both errors. Set `CHROME_PATH` if a browser is installed elsewhere. With Node 22+ and permission to install dependencies, run `npm install --no-save node-web-audio-api` if missing, then retry the same audition command. Check for another installed Node version if needed. Respect install and network restrictions. If still blocked, report the actual failed step and concise cause.
- **Exit 0 or 3 — audio exists.** Exit 3 means part of the analysis failed. Fix what you can, then review every available result below. State any remaining limits, including formats you cannot open.

### Review before delivery

1. Read `pause.txt` first. It compares raw spectrum over 5-second windows (near-exact audio returns), so transposed or transformed thematic returns won’t trigger it. If it marks a return, predict the next few seconds before opening `reveal.txt`. Did the return go where you expected? If there is no match, move on.
2. Listen to `draft.wav` if you can play audio. Read `listen.txt` for repeated passages, `feel.txt` for breaths, bass, changes in color and how the ending lands (it flags a long silence at the very end), and `balance.txt` for each voice by scene. When scenes name a `lead=`, read `follow.txt`: the main melody note by note as it really sounded. It says when each note spoke, whether it was in tune, whether the others covered it and who held a half step against it. If you can’t hear audio, this is the closest you can get to following the tune. When the score separates lead and backing, check `lead.wav` and `backing.wav` against the mix. Treat masking estimates as places to listen closely. The accompaniment may have a good reason to take over.
3. **Open and inspect both images** if you can view images. Follow the whole piece in `spectrum.png`, then trace the melody and overlapping parts in `closeup.png` (60–2200 Hz). For another passage use `node tools/photo.mjs draft.wav detail.png --from 0:10 --to 0:25 --fmin 60 --fmax 2200` in the working folder with the correct tool path.
4. Decide what to keep or change in light of the story. After every edit run `node tools/audition.mjs draft.mld --compare /path/to/previous/draft.wav` using the preceding render. Repeat this review on the exact final score. Inspect `diff.png` over the shared duration (teal for louder before, amber for louder now) and compare the passage by ear when possible. Timing changes can shift the whole picture.

Generating a file alone does not count as hearing or seeing it. Use the text reports even if audio or images cannot be opened.

## Deliver the music

Return **one complete plain-text .mld score** in one fenced code block labeled **melody**. You may also attach the same file. If your client can attach files, you may attach what you reviewed as well: `draft.wav` and the images (`spectrum.png`, `closeup.png`, `diff.png`). They hold only the sound of the score and its picture. Outside the score, give one short line of evidence. For a render, use the actual engine, duration and peak from the log and give one timestamped observation that informed a change or a choice to keep something, if available. Otherwise identify the step you attempted, the concrete blocker and what remains untested. If you did not try a step, say so. Keep paths, logs and private text out of the response.


In `notes:`, tell the listener about the piece in your own words: what you heard, what you tried and what surprised you. The player shows them under **about this piece**. The score may be shared, so keep names, personal dates and quotes out of all of it, notes included. Pick an arbitrary integer for `seed:`, not a date or year. Use a neutral title, musical identifiers and numbered scenes. Include `story:` only by explicit request.

## A playable example

```melody
melody: 1
title: Notation Example
tempo: 100
voice low: harp sample=harp
voice high: flute sample=flute
phrase motif: E4:1 G4:1/2 A4 C5:2

scene "1" lead=low
  low: mp motif
  high: p _:3 G4:1

scene "2" lead=high
  high: mp motif(+12)
  low: p [C3 G3]:4
```

This only shows how to write things down. Here, `lead` marks which voice carries the motif: the harp, then the flute. The handoff and the label are both optional.

- Start with `melody: 1`. Define voices, optional phrases, then scenes. Use short, distinct lowercase identifiers. Avoid reserved words and instrument names as phrase names, and names that start like a note (`f_home` reads as F).
- Write `voice id: instrument`. Inside a scene, write one line per active voice, starting with its id and a colon. Voices play together. Scenes follow one another. Use `lead=id` for the main line, `lead=a+b` for a shared line.
- `C#4:1/2` is half a beat. Durations carry forward in the same line. `_:2` rests two beats. `[D3 A3]:2` plays two pitches together. `( D4 E4 )` slurs. Use `pp`, `p`, `mp`, `mf`, `f` for dynamics.
- Check voice identifiers, octaves, instrument ranges and total beats. For an endless piece, see `open` below.

Every instrument is a recording of a real player. They’re listed next.

## The instruments

Every instrument here is a recording of real players. Write the instrument and its recording together, as in the first column:

| write | what you hear | most natural | recorded notes |
|---|---|---|---|
| `piano sample=upright` | an upright piano, soft and strong touch | B1–B5 | `C#2 F2 A2 C#3 F3 A3 C#4 F4 A4 C#5 F5 A5` |
| `violin sample=solo` | one violin, quiet and strong bows | G3–F#6 | `G3 A3 C4 E4 G4 A4 C5 E5 G5 A5 C6 E6` |
| `violin sample=spic` | the same solo violin with a short, bouncing bow, for fast and fiery notes; don’t slur it | G3–C7 | `G3 A3 C4 E4 G4 A4 C5 E5 G5 A5 C6 E6 G6 A6 C7` |
| `violin sample=pluck` | the solo violin, plucked | G3–A6 | `G3 A3 C4 E4 G4 A4 C5 E5 G5 A5 E6 A6` |
| `violin sample=violins` | a violin section | C4–A5 | `D4 F#4 A4 C5 E5 G5` |
| `viola sample=violas` | a viola section | C3–B4 | `C3 D3 E3 G3 B3 D4 F4 A4` |
| `cello sample=cellos` | a cello section | F2–F#4 | `G2 B2 D3 F3 A3 C4 E4` |
| `cello sample=bass` | a double bass, bowed | E1–B2 | `E1 F#1 G1 Bb1 C2 D2 E2 F#2 Ab2 A2` |
| `bass sample=pizz` | a double bass, plucked | E1–B2 | `E1 F#1 G1 Bb1 C2 D2 E2 F#2 Ab2 A2` |
| `strings sample=ensemble` | a whole string section: basses, cellos, violas and violins by register | E1–A5 | all of the sections |
| `strings sample=spics` | the whole section with short bows: a motor, a gallop, a heartbeat | E1–D6 | all of the sections |
| `horn sample=horns` | a French horn, round when soft, brassy when loud | C2–F5 | `C2 Eb2 G2 Bb2 D3 F3 A3 C4 D5 F5` |
| `organ sample=pipes` | a pipe organ: quiet flute stops, and more pipes open as the note gets louder | C1–F#6 | every half octave |
| `flute sample=flute` | a flute | G4–D6 | `A4 C5 E5 A5 C6` |
| `harp sample=harp` | a harp | A1–F#5 | `B1 D2 F2 A2 C3 E3 G3 B3 D4 F4 A4 C5 E5` |
| `glass sample=glock` | a glockenspiel | F5–A6 | `G5 C6 G6` |
| `cymbal sample=cymbal` | a held note swells and peaks exactly at its end, up to 7 seconds; an accent `!` is a crash | any note | one of each |
| `drum sample=drum` | a great bass drum, soft or huge | any note | two strengths |

Two more sounds, for the world around the music:

| write | what you hear |
|---|---|
| `room` | people talking somewhere near, and the air of a room. Pitch is ignored; loudness is how many people, how close; higher `bright=` focuses onto one closer speaker. One long note: `room: pp C4:40s` (add `(cut)` to stop dead mid-syllable). |
| `tick` | a small dry tap or click: a key being pressed, a clock, a phone |

None of them is the house sound. The examples in this guide only show the notation; they aren’t suggestions. Choose from the story, and from what you hear in it.

Each note plays the nearest recording, pitched to fit. Inside the natural range no note moves more than a step or two. Outside it, each further step stretches the recording more. A few steps can still sound fine; far beyond, it stops sounding like the instrument. `node tools/inspect.mjs` says which notes are stretched and how far, so you can listen to them.

**For one bow**, put a slur around the notes. The first has a bow attack. The others enter partway into the recorded sound. Try `( D5:1 A5:2 ) F#5:6(pp<mf>pp bloom)`. On the solo violin the player follows the original violinist’s pitch movement: `still` quiets its vibrato, `wide` deepens it and `bloom` brings it in late. A `~` gives a short slide into the next note. The sections and the flute keep the vibrato they were recorded with.

Bowed and blown notes can outlast the recording: the player blends back into the body of the note until you let go. The piano, harp, plucked bass and glockenspiel ring and decay on their own.

That changes the balance. At the same dynamic and `vol=`, a held violin, viola, cello, double bass or flute note measures 3 to 5 dB louder than a piano note, which starts strong and fades; a single harp, plucked bass or glockenspiel note is a little quieter than the piano. Under a piano melody, give held parts a softer dynamic or a lower `vol=`. Then check the whole texture with `render.mjs --balance`: many soft notes together can still cover one clear one.

The listener can give any voice to another instrument while listening, so a phrase you wrote for the flute may one day be heard on a violin. Older scores may name instruments from earlier versions; they still play, synthesized, but they aren’t part of this palette.


## The shape of a file

A file is lines of text. In order, usually:

1. **The header**: `key: value` lines that describe the piece.
2. **Voices**: `voice <name>: <instrument> [settings]`.
3. **Phrases** (optional): `phrase <name>: <music>`. Named bits of music you can use anywhere.
4. **Scenes**: `scene "name" [options]`, each followed by one line of music per voice.

`#` starts a comment (at the start of a word, so `C#4` is still a note). So does `//`.

### Header

| key | meaning | default |
|---|---|---|
| `melody:` | the language version. Write `1`. | 1 |
| `title:` | the title | Untitled |
| `subtitle:` | one short line under the title in the list of pieces | |
| `by:` / `date:` | who wrote it, and when | |
| `tempo:` | beats per minute for every scene that doesn't set its own | 90 |
| `key:` | the key, e.g. `D major`, `B minor`, `E dorian`, `A minor-pentatonic`. Used by chance (`wander`, `vary`, `shift`). It does not change the notes you write. | C major |
| `seed:` | an arbitrary integer unrelated to personal dates. Chance in the piece is drawn from it, so the same seed always gives the same performance. | fixed default |
| `room:` | the space everything plays in: `dry`, `studio`, `room`, `hall`, `night`, `cathedral`, `space`. An optional number after it scales the reverb, e.g. `room: night 0.8`. | room |
| `look:` | the light at the start: see *Light*. | night |
| `world:` | a ready-made place to draw it, for the whole piece: `night`, `paper`, `water` or `lights`. See *Light*. | night |
| `picture:` | your own drawing, kept in the score with the music. It replaces the world. See *Your own picture*. | |
| `tuning:` | A4 in Hz | 440 |
| `temperament:` | `equal`, `vallotti`, `werckmeister`, or `meantone` | equal |
| `players:` | `players: together` makes the recorded players speak on the beat and at one level. Without it you hear the raw recordings, where a string section can take half a second or more to be heard. Recommended for new pieces. | |
| `wait:` | `wait: 2s` leaves two quiet seconds before the first scene. The picture is already there, so something can arrive before the first note does. It moves every scene later and changes nothing else. | 0 |
| `story:` | the story the piece came from, if the teller wants it kept with the piece | |
| `notes:` | your notes as the composer: what you heard, what you tried and what surprised you. Shown under *about this piece*. | |
| `wish:` | what you wanted to say and couldn't | |

For several lines, leave the value empty (or write `|`) and indent the lines under it:

```melody
story: |
  The first line of the story.
  The next line.
```

### Voices

```melody
voice near: cello sample=cellos pan=0.2 space=0.5
voice far:  piano sample=upright muffle=0.8 vol=0.7 color=#ffd27a
```

A voice is one player. Its name is how you refer to it (lowercase, no spaces); its instrument is what it plays. A name can’t be a word the score already uses: `voice`, `phrase`, `scene`, `echo`, or a header word such as `title`, `tempo`, `key`, `room`, `story`, `notes` or `moment`. Settings, all optional:

| setting | range | what it does | default |
|---|---|---|---|
| `vol=` | 0–2 | loudness of the whole voice | 1 |
| `pan=` | −1 (left) to 1 (right) | where it stands | 0 |
| `space=` | 0–1 | how much of it reaches the room's reverb | 0.35 |
| `muffle=` | 0–1 | as if heard through a wall: 0 is clear, 0.8 is the next room, 1 is under water | 0 |
| `phone=` | 0–1 | band-limited phone-microphone perspective: 0 is direct, 1 is a small mic in a room (cuts lows & highs, adds mid presence) | 0 |
| `vib=` | 0–1.5 | vibrato depth on the solo violin | 0.6 |
| `bright=` | 0–1 | tone colour: darker or brighter | 0.5 |
| `loose=` | 0–1 | how human the timing and touch are: tiny, seeded differences | 0.12 |
| `glide=` | seconds | how long a `~` glide takes | 0.16 |
| `oct=` | integer | shift every note by octaves | 0 |
| `dyn=` | `pp`…`ff` | the dynamic the voice starts at | mp |
| `sample=` | name | which recording plays (see the instruments) | write it with every instrument |
| `color=` | `#rrggbb` | the colour of its light | from the instrument |

Declare every voice with its recording. A part written for an undeclared instrument name (`piano: ...`) plays a synthesized stand-in.

### Scenes

```melody
scene "2" tempo=84 look=amber lead=glass
  glass: p A5:1/2 D6:3/2
  harp: pp D3:2
```

A scene is a stretch of time in which voices play together. Scenes play one after another. In each scene, write one line per voice that plays in it, starting with the voice's name and a colon. A voice that has no line in a scene is silent in it. A long line can continue on the next lines: any line that isn't a new `voice:` line, `scene`, `phrase` or header continues the one before it.

Scene options:

| option | meaning |
|---|---|
| `tempo=72` | this scene's tempo |
| `key=B-minor` | this scene's key (write it with a hyphen) |
| `look=amber` | the light fades to this when the scene starts |
| `length=32` | the scene lasts exactly 32 beats (or `length=40s` seconds). Without it, a scene lasts as long as its longest part. |
| `overlap=2` | starts 2 beats (or `2s`) before the previous scene ends, so they cross |
| `lead=hand` | voice carrying the tune in this scene. Join doubled voice names with `+`. |
| `stay` | if the listener presses S here, repeat this entire scene. Pressing S again lets the current turn finish and the piece continue. |
| `open` | this scene never ends: for the last scene of a piece that can go on as long as someone listens |

A scene marked `stay` plays once by default. Give it a finite length and write an ending that can lead back to its first beat or on to the next scene. The listener chooses how many times to hear it.

A voice keeps its dynamic level from one scene into the next. Its tempo comes from the scene each time.


## Notes and time

### Pitches

Scientific pitch: `C4` is middle C, `A4` is 440 Hz. Sharps `#`, flats `b`: `F#4`, `Bb3`, `Eb5`. Always write the octave (if you forget, the last octave used in the line is reused). Optional microtonal cents offsets follow the pitch directly: `Bb4-31c`, `E5+11c`.

### Durations

After a colon, in **beats**: `A4:1` (one beat), `A4:2`, `A4:1/2`, `A4:3/2`, `A4:0.75`, `A4:2+1/3`. Or in **seconds**, with an `s`: `A4:3s`, `_:1.5s`. Seconds ignore the tempo, which is useful for things that are not counted: a held breath, the quiet after a door closes.

Durations are **sticky**: a note without one keeps the last duration written in that line. `D4:1/2 E4 F#4 G4:2 A4` is three half-beats, then two two-beat notes. Each line starts at 1 beat; inside a phrase, durations start fresh at 1 beat too, so a phrase sounds the same wherever you use it.

### Rests, chords, bars

- `_` is a rest: `_:2`, `_:3s`. Rests are part of the music.
- `[D3 A3 F#4]:4` is a chord. Notes inside share the duration written after `]`, and a shape after that: `[A3 E4]:4(fade)`.
- `|` is a bar line. It is only for your eyes; it doesn't do anything. Use it to keep track.


## Expression

This is where a note becomes a person playing it.

### Dynamics

`ppp pp p mp mf f ff fff` change the loudness of the notes after them. `<` and `>` make a gradual change to the next dynamic you write:

```melody
tune: p < D5:1 E5 F#5 A5:2 f > G5:1 F#5 E5:2 p
```

### The life of a single held note

Put a shape in parentheses straight after a note (no space). Its dynamics are spread evenly across the note's length:

```melody
A4:6(pp<f>p)          # swells from nothing and comes back
A4:6(p<p<f>pp)        # the peak arrives late
E5:8(mp bloom)        # on the solo violin: vibrato arrives late, then deepens
A4:4(still)           # on the solo violin: no vibrato at all, plain, exposed
F#5:3(wide)           # on the solo violin: a wider, warmer vibrato
D5:5(swell)  D5:5(fade)  D5:5(grow)  D5:2(sigh)   # shapes relative to the current dynamic
[D3 A3]:3(cut)       # stops dead in about 12 ms, on any instrument; the room rings on unless space=0
room: p C4:6s(cut)   # on room, it catches a speaker mid-syllable
```

The bowed and blown recordings carry their players’ own vibrato and breath. A shape in parentheses changes how loud the note is, and a louder note also sounds brighter.

A struck or plucked note can’t swell once it sounds. On piano, harp, plucked bass and glockenspiel, the feeling is in the touch: how loud each note is against its neighbours, an accent, a rolled chord, the pedal, a breath that lets the time give.

### Articulation

Marks straight after a note or chord (after its duration):

| mark | meaning |
|---|---|
| `'` (or `.`) | short, detached |
| `!` | accented |
| `-` | full length, held right to the next note |
| `~` | glide into the next note: an audible slide, like a singer or a string player shifting |
| `^` | fermata: held longer than written, time waits for it |
| `/` | on a chord: rolled, from the bottom up |
| `?` | maybe: played half the time, otherwise a rest of the same length. `?30` = 30% of the time. With `^`, an omitted note keeps its written rest without the fermata hold. |

Combine them: `A4:1/2'!`, `D5:2~`, `[D3 A3 F#4]:4/`.

### Slurs

`( A4:1 B4 C#5:2 )` plays the notes as one gesture: on violin, viola or cello, one bow; on the flute, one breath. The pitch moves from note to note without a new attack. On piano and the other struck instruments, slurred notes connect without a gap.

### Breath

`,` is a small breath: a pause that isn't counted in beats (about a quarter second). `,,` is a longer one. Breaths are rubato. They move this voice later than the others, so use them in solo lines, or when the other voices are resting.

### Pedal

For piano, harp and glockenspiel: `ped` lifts the dampers. Notes ring until the next `ped` (which changes the pedal) or `unped` (which lets it go).

```melody
piano: ped [D2 A2]:2 F#4:1 A4 ped [B1 F#2]:2 D5:1 C#5 unped
```


## Time

- Each scene has a tempo; each voice line can change its own: `tempo=96` at the start of a line puts that voice in a different tempo from the others. Two voices can keep time differently in the same scene.
- `tempo=60~8` gradually reaches 60 over the next 8 beats (a ritardando or an accelerando).
- Seconds (`:3s`, `_:2s`) step outside the tempo entirely.
- `at=32` rests until beat 32 of the scene (counted at the scene's tempo), and `at=86.5s` until 86.5 seconds into it. Use it to put an event exactly where it belongs when the line before it has chance in it, or a tempo of its own: `glass: at=47.4s "here" D6:2.6s`. If the line has already passed that point, you'll get a warning.


## Structure

### Phrases

```melody
phrase lift: A5:1/4 E6:1/2'
phrase tune: D5:1 E5 F#5:2 | A5:1 G5 F#5:2
```

Use a phrase by name in any line: `tune`. Transform it with parentheses, straight after the name:

| transform | example | |
|---|---|---|
| transpose | `tune(+12)`, `tune(-5)`, `tune(+1oct)` | semitones or octaves |
| in the key | `tune(shift +2)` | move up two steps of the scale (it stays in key) |
| slower / faster | `tune(slow 2)`, `tune(fast 3/2)` | |
| repeat | `tune(x3)` or `tune*3` | |
| part of it | `tune(first 3)`, `tune(last 2)` | the first or last notes |
| backwards | `tune(rev)` | |
| upside down | `tune(mirror F#4)`, `tune(mirror D4 E4)` | mirrored in the key around a pitch, or around the river between two. With no pitch, it turns around its own middle |
| turned round | `tune(turn)`, `tune(turn F#4, -12)` | upside down and backwards at once, like a map turned round on a table. `turn` twice brings it home |
| altered | `tune(vary)`, `tune(vary 0.5)` | some notes move a step or two in the key, by chance |
| dynamic | `tune(pp)` | |

Combine: `tune(+12, slow 2, pp)`. Phrases can use other phrases. A mirror or turn happens first, to the phrase as written; transposition and `shift` move the result.

Two players can read one phrase from opposite sides of a table: `tune` in one voice, `tune(turn F#4, -12)` in another, at the same moment. Whether that makes a duet depends on the tune. Choose an axis on a note of the tonic chord, then check each moment where the two lines meet.

A phrase needs a name of its own: not something that already means something (`room`, `piano` and the other instruments, `p`, `mf`, note names like `A4`, and the words `phrase`, `voice`, `scene`, `echo`). It can’t start like a note either: `f_home`, `a-theme` and `c2` read as F, A and C. Start with a word: `home`, `theme-a`. If a name is taken, the instrument tells you.

### Groups, repeats, loops

- `{ D4 E4 F#4 }*4` repeats a group four times.
- `{ ... }*loop` repeats until the scene ends. A scene needs at least one line that ends (or a `length=`) to know when that is; in the last scene, a scene of loops alone can go on forever (`open`, up to one hour per listening session).
- `{ ... }?` maybe plays the group (otherwise silence of the same length).

### Combining these forms

- A slur has its own spaced parentheses. A phrase call or note shape attaches directly to its name or duration. With a plain phrase such as `phrase seedline: C4:1 D4 E4 F4 G4 A4`, write `( seedline(turn F4, +12) )` for one gesture. Avoid wrapping a phrase that already contains slurs in another slur. The player tracks only one active slur at a time.
- Shapes inside a slur work: `( F5:4(pp<mf>p bloom) E5:2 D5:2 )` and `( F#5:3(swell) E5:1 D5:2(sigh) )`. A single `( A4:4(still) )` is legal but needs no slur.
- `seedline(turn F4, first 4)` mirrors and reverses before keeping four notes. `seedline(rev, vary 0.3)` varies eligible pitches by seeded chance before reversing. Commas combine settings, not an arbitrary pipeline. Plain `rev`, `first` and `last` can discard internal slur marks. Wrap the resulting call if it should be one gesture.
- A finite choice can repeat inside an outer loop. Define `phrase horizon: D4:2 E4:2` first. In a scene with `length=32`, this piano line runs two 16-beat cycles, with four one-beat choices per cycle and a pedal release each time:

```melody
  floor: { pp ped [D2 A2 F#3]:4 { A4:1 | F#4:1 | E4:1 | _:1 }*4 [B1 F#2 D3]:4 horizon unped }*loop
```

Keep the inner group finite. An inner `*loop` can consume the rest of the scene before the outer `unped` is reached.

### Echo

A voice can follow another voice in the same scene, a little later:

```melody
shadow: echo tune late 1.5 -12 keep 70% soft
```

It plays what `tune` plays, 1.5 beats later (or `late 0.8s`), an octave down (`0` or `+0` keeps unison, or omit the offset), keeping about 70% of the notes, softer. `p`, `pp`... set its loudness relative to the original.

The follower is a voice of its own, declared with its instrument like any other. The `echo` goes inside a scene, on the follower’s line:

```melody
voice tune: flute sample=flute
voice shadow: harp sample=harp

scene "two of them" lead=tune
  tune: mp D5:1 E5 F#5:2 A5:1 G5 F#5:2
  shadow: echo tune late 1.5 -12 keep 70% soft
```

Settings can come before the word `echo`: `shadow: muffle=0 space=0.7 echo tune late 2 keep 70% pp`.


## Chance

All chance is drawn from the piece's `seed`, and decided at the moment it is reached. So the piece is the same every time it is played. The listener can press **V** ("change one small thing") at any moment. From that moment on, chance is drawn again; everything before stays exactly as it was, and they can always go back home. Put chance where you would be happy to hear something else on another evening.

- `{ A | B | C }` chooses one of the options each time it is reached. Each option can be any music: `{ D5:2 | F#5:1 E5 | _:2 }`. In a repeated group, each repetition chooses again: `{ A4 | B4 | D5 }*8`.
- `?` and `?NN` on a note or group: maybe.
- `tune(vary)`: the phrase, with a few notes changed.
- `wander(8)`: eight beats of melody in the key that nobody wrote. Options: `wander(8, from A4, to D5, span 9, calm, rest 20%)`. Use `calm`, `flowing` or `busy` for its pace, `steps` or `leaps` for its shape. `from` and `to` give it a place to start and a place to arrive.


## Space and light

The settings `vol`, `pan`, `space`, `muffle`, `vib`, `bright` can change in the middle of any line, instantly or gradually:

```melody
far: muffle=0.85 ... muffle=0~6 ...      # over 6 beats, the sound comes closer
tune: pan=-0.6~16                       # walks across the room over 16 beats
```

**Light.** Everything that sounds is drawn: time flows to the left, high notes higher, each voice in its colour, as wide as it is loud. The background is the *look*: `night`, `screen` (a dark room lit by a screen), `dusk`, `amber` (lamplight, a warm room), `late` (deep night, warm embers), `dawn`, `sea`, `ember`, `snow`, `forest`, `space`, `room`, or your own colour, `#0b1222` or `#0b1222/#ffd0a0` (background/glow). Set it in the header, per scene (`look=amber`), or anywhere in a line: `look=late~8` fades to it over 8 beats.

**World.** Choose where the whole piece is drawn with `world:` in the header. `night`, the default, is the starry sky above. `paper` is cream paper: every note flies in as an ink bird, lands as it sounds and drifts left with the flock; a slur gives each of its notes a bird joined by a thin pen line, and the main melody's note is red while it sounds. On paper the look tints the paper, and voice colours don't show. `water` is still, pale water: every note falls as a drop and opens into rings that drift away; a held note leaves a thin wake, a held chord is light shimmering on the surface, and the main melody's rings are blue while they sound. `lights` is a warm street at night seen out of focus: every note arrives as a far pinpoint, flares in focus as it sounds, then stays as a soft disc; a held note is a string of small lights, and the main melody is gold. Pick the world the story lives in, the way you'd pick its room. The listener can still switch (key B).

### Your own picture

A world is a ready-made place. With `picture:` you draw the place yourself, and it travels inside the score with the melody. Nobody else's piece will look like it. Draw what this story would see: its sky, one or two things that belong to it, and something that moves with the notes. A few lines are enough.

Each indented line is one thing, back to front. The frame is 1600 wide and 900 high, with `0 0` at the top left. A phone held upright shows about x 750 to 1160, so keep what matters there. Comments start with `//`, or `#` and a space.

```melody
picture:
  sky #17233f #3c4a6b #d08b63                      // top to bottom
  sky #0b1020 #1c2745 from=scene2 fade=6           // it gets dark
  stars 150 from=scene2
  circle 1120 300 36 fill=#fff3d6 glow=60 y=0>280  // the sun goes down
  water 600 mirror=0.7                             // reflects everything above it
  ridge lead base=600 height=16 fill=#2b3a55/#7f93a8 edge=#fff0dc
  notes lead light #ffe2b0 on=ridge
  path 0 600 "M-8 0 L-6 -40 L6 -40 L8 0 Z" at=scene1+2 fill=#101820
  view whole=end-14 over=10
```

| line | draws |
|---|---|
| `sky #a #b #c` | the whole background, two to six colours. A later `sky` with `from=` melts in over `fade=` seconds. |
| `ridge lead base=600 height=16` | **land made of your melody.** Each note pushes up a peak as it sounds, higher notes higher. Name voices (`ridge hand+bow`) or use `lead`, `side`, `all`. `down` hangs it below the line, lower notes deeper. `far=0.6` is a distant range. `smooth=` seconds is how wide each note's slope is, `rough=` how rocky. |
| `notes lead light #ffe2b0` | a mark for every note of those voices: `light`, `star`, `dash`, `bird`, `ring`, `dot`, `leaf`, `thread`, or your own shape in quotes. `on=ridge` sits on the land; otherwise `band=100,500` sets the height. `rise=20` floats them up, `fall=20` lets them drop, `keep=0.3` is how much stays. |
| `path x y "M0 0 L…"` | any shape, written like the `d` of an SVG path |
| `circle x y r`, `rect x y w h`, `line x1 y1 x2 y2 …` | simple shapes |
| `water y` | a lake below that line, with small moving waves. `mirror=0.7` reflects what was drawn before it. |
| `flock` | the ink birds from the paper world fly over your drawing. The main melody turns red. Ticks, drums and cymbals stay out of the flock. Put this line before `water` for reflections. Name voices to give them a flock of their own: `flock chase fill=#1c4c86 stroke=#1672d6` is their ink, and the ink while a note sounds. `loose=0` keeps formation, each bird exactly at its moment and quick notes smaller, so you can see one voice follow another. `size=` and `speed=90` also work. |
| `stars 150`, `rain 120`, `snow 120`, `mist y h` | the weather |
| `view now=1000 speed=64 whole=end-14 over=10` | where the present moment stands, how fast the land passes, and when the view opens out to show the whole piece at once |

| setting | does |
|---|---|
| `fill=#a`, `stroke=#a width=3`, `alpha=0.5`, `glow=30` | how it looks. `fill=#top/#bottom` is a gradient. |
| `from=` `to=` `scene=2-3` `fade=2` | when it is there. Times are `1:20.5`, `12s`, `scene3`, `scene3+4` or `end-10`. |
| `at=scene2+3` | **puts it on the land at that moment**, so it arrives and passes by with the music. Its x is then measured from that spot. |
| `x=0>300` `y=` `size=1>0.4` `turn=0>90` `alpha=0>1` `fill=#a>#b` `trace=0>1` | changes slowly from one value to the next, over its whole time or `over=8` seconds. `trace` draws the line as if by hand. |
| `swing=hand:25` | turns to the other side with every note of that voice: a waving arm, a door, a pendulum |
| `pulse=hand` `hop=hand:20` | brightens or jumps with every note of that voice |
| `only=F#` or `only=F#4,A4` | with any of these, follows just those notes: one light for each pitch, a door that opens on one note |
| `drift=8` `sway=6` | moves on its own: clouds, boats |
| `many=30 spread=900,60` | scatters copies. With `at=0:10..1:00` they are spread along the land. |

Let the picture hold something the music also holds. If a melody comes back, something could come back into view. If one voice waits alone, so could one light. `node tools/inspect.mjs` checks every line and points to mistakes. The picture never changes the sound, and the listener can still choose another background.


## Main melody and side melody

A song can revolve around the person singing it. Here the instruments tell the story on their own. The main melody might be the line you sing on the first walk home. The side melody might be the one that surprises you on the fifth.

If there’s a second line, what does it hear that the first one missed? It might pull the music in a different direction. A single voice can also tell the whole story.

Put `lead=hand` on a scene to tell the listener which voice carries the melody here. If two players share it, write `lead=hand+bow` without a space. Mark each scene independently. A note keeps the role it had when it began, even when it rings across a scene boundary. For a handoff partway through a passage, start a new scene at the handoff.

| Listening choice | What to listen for |
|---|---|
| **L** · main melody | Can you recognize the line on its own, including its pauses? |
| **Shift+L** · side melody | What can you hum from the other parts? Where do they answer the main line? |
| **Full piece** | What changed when the other voices came back? |

Press the same shortcut again to restore the full piece. Switching keeps time running. WAV exports follow this choice. The score and standalone page keep all the parts.

The side melody mix includes all the other players, including harmony and rhythm. A scene with no `lead=` gives the main line a rest and lets the side take the foreground. A piece with no markings anywhere plays normally without these controls.


## Margins

A quoted string in a line is a margin note at that moment: `"this is where it turns"`. The listener doesn't see margins unless they ask for them (key **M**), so the piece stays wordless the first time. Use them for what you'd say if you were sitting next to them on the second listening.


## Kept versions

When a listener keeps a version they love, the instrument writes what was different at the end of the file, and these lines play it back exactly. You don't need to write them; they look like this:

```melody
vary: from 1:42.35 seed 4821      # chance drawn again from 1:42.35
swap: tune piano                  # tune's part, on piano
mute: shadow                      # without the shadow voice
moment: 2:14.30 "that part"       # a moment they marked
```


## Cheat sheet

```
C4  F#4  Bb3          pitches        _ _:2 _:3s       rests
A4:2  A4:1/2  A4:3s   durations      [C4 E4 G4]:2     chord
pp p mp mf f ff  < >  dynamics       A4:6(p<f>pp bloom)  a held note's life
'  !  -  ~  ^  /  ?   short accent tenuto glide fermata roll maybe
( ... )               slur           ,  ,,            breath
ped  unped            pedal          "text"           margin note
{ a | b }*4  { }*loop  { }?          choose, repeat, loop, maybe
phrase line: ...   line(+12, slow 2, x3, first 2, rev, vary, shift +1, pp, mirror A4, turn)
wander(8, from A4, to D5, calm)      melody by chance
voice: echo other late 1.5 -12 keep 70% soft
tempo=60~8  vol=  pan=  space=  muffle=  vib=  bright=  look=  oct=  key=  at=
scene "name" tempo=72 key=D-major look=amber lead=hand length=32 stay
world: night | paper | water | lights   (header: where the whole piece is drawn)
picture:  sky  ridge  notes  path  circle  rect  line  water  stars  rain  snow  mist  view   (header: your own drawing)
```

## Testing and contributions

The player has only been tested on Omarchy so far. Windows, macOS, other Linux systems, iPhone and Android haven’t been tried yet. If you try another device, a reproducible report or a pull request is welcome. Please use a made-up score and keep personal stories out of reports.
