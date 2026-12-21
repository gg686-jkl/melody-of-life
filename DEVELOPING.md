**English** · [简体中文](zh-CN/DEVELOPING.md)

# Developing Melody of Life

Melody of Life is plain JavaScript and a few Node scripts. There's no npm install, no framework and no account to make. You can run it on your own computer, put your own copy online, or change the instrument itself.

If you can hear something it can't do yet, change it.

## What you need

- [Node.js](https://nodejs.org) 22.4 or newer, and Git. That's all you need to build and test.
- To render scores to audio from the terminal (optional): Chrome, Chromium or Edge, or, without a browser, `npm install --no-save node-web-audio-api` (Node 22 or newer; a bare Linux container may also need `libpipewire-0.3-0 libasound2 libdbus-1-3`). WAV needs nothing else. MP3 needs [FFmpeg](https://ffmpeg.org), and FLAC needs the [FLAC tools](https://xiph.org/flac/).

## Run it on your computer

```sh
git clone https://github.com/gg686-jkl/melody-of-life.git
cd melody-of-life
node tools/build.mjs
```

Now open `melody-of-life.html` in your browser. Double-clicking it is enough. That one file is the whole instrument: the player, the 25 recorded instruments, the four pieces and the guide. It works offline, and you can copy it anywhere.

To run the website version instead:

```sh
node tools/build.mjs --pages
python3 -m http.server 8000 --directory docs
```

Then open <http://localhost:8000>. The website loads its recordings as separate files, so it needs a server. Any static server works.

## Put your own copy online

The website is static files in `docs/`, so any static host can serve it. With GitHub Pages:

1. Fork this repository.
2. Go to **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/docs`, and save.
3. After a minute or two, it's live at `https://<your-name>.github.io/melody-of-life/`.

After every change, run `node tools/build.mjs --pages`, then commit `docs/` and push.

Three places point at this repository. Change them in your copy if you want them to point at yours:

- `src/prompts.js`: the link to `LANGUAGE.md` in the prompt people copy to an AI.
- `src/shell.html`: the `og:url` and `og:image` tags, which make the link preview on X and other apps.

## How it fits together

```
src/language.js    the score language: the text of a .mld file → a timeline of sounds
                   (pure: no page, no audio, same text and seed → same piece)
src/audio.js       the instruments: Web Audio, the recordings, the rooms
src/player.js      puts sounds on the audio clock a little ahead; seeking, staying, varying
src/picture.js     draws the picture: a composer keeps in the score
src/view.js        what you see while it plays: the night sky, ink birds on paper, rings on water, or lights (world:)
src/app.js         the page: the opening screen, controls, keys, "Make a melody"
src/photo.js       the frequency photo (G)
src/ear.js         the composer's ear (R). With returns.js and companion.js, it listens
                   to the sound itself, never the score
src/prompts.js     the prompt copied to an AI (always English)
src/i18n.js        the Chinese text for the main path
src/shell.html     the page template; src/style.css is its look
assets/            the recorded instruments (CC0, see assets/README.md)
pieces/            the four scores
LANGUAGE.md        the score language, for people and AIs. It's built into the player too.
tools/             build, tests, and tools for rendering and listening
docs/              the built website, served by GitHub Pages
```

`tools/build.mjs` puts everything into `src/shell.html`: the scripts in a fixed order, the styles, the license, `LANGUAGE.md` and the scores. The offline build embeds the recordings, which is why it's about 13 MB. The website build splits them into `docs/opening.json`, which covers what the four pieces need first, and `docs/orchestra.json` for everything else.

Never edit `melody-of-life.html` or `docs/index.html` by hand. Every build overwrites them.

## The change loop

1. Edit something in `src/`.
2. Run `node tools/build.mjs` and reload `melody-of-life.html`.
3. Press **?** in the player for every key. In the browser console, `mol.help()` lists the hooks for rendering a passage, keeping one voice alone, saving audio and reading what the ear heard.

Before you commit, run every check:

```sh
node tools/build.mjs && node tools/build.mjs --pages
node tools/test.mjs
node tools/test-audition.mjs
node tools/test-ear.mjs
node tools/test-prompts.mjs
node tools/test-program.mjs && node tools/test-program.mjs --pages
```

| Check | What it guards |
|---|---|
| `test.mjs` | The promises the language makes. Every piece compiles without warnings. The same file and the same take give the same piece. "Vary from t" never changes anything before t. Swapping an instrument changes only that voice. Nonsense gets warnings, never a crash. |
| `test-audition.mjs` | Checks inspection stops, render fallback and partial analysis failures using isolated test doubles. |
| `test-ear.mjs` | The composer's ear and its memory of returns. |
| `test-prompts.mjs` | The prompt people copy. Every phrase marked for Chinese has a translation. |
| `test-program.mjs` | What reached the built player: the reviewed scores, the recordings, the license, and this repository's README cards and films. |

## Change the score language

`src/language.js` and `LANGUAGE.md` change together. AIs only know what `LANGUAGE.md` tells them, so a feature they can't read about doesn't exist for them. Add a promise to `tools/test.mjs` for anything new. A score that worked yesterday should play the same way tomorrow.

## Add your own piece

You don't need to build a piece into the player to hear it. Press **Load score** on the page, or drop the `.mld` file onto it.

To feature it on the opening screen of your copy, put it in `pieces/` and run:

```sh
node tools/add-piece.mjs pieces/05-my-piece.mld
```

Only scores listed in `tools/program.json` get built into the player, and only in their public form. That form keeps every note but drops what can carry personal details: comments, story and notes fields, scene names and quoted margin notes. If your file has any of those, the script shows the lines first and changes nothing until you add `--write`. It also lets the file into Git, which ignores every other score so nothing private is committed by accident.

Because the public form drops the notes, the line a listener sees before a built-in piece plays comes from `tools/about.json`: a short inspiration per score, in English and optionally Chinese. A piece without an entry simply starts without one.

`test-program.mjs` checks this repository's own page: four pieces, each with a card in `README.md` and a film in `docs/clips/` (`<name>.webp` and `<name>.mp4`). In your copy, add those or change that test.

## Render and listen from the terminal

Run `node tools/audition.mjs draft.mld` first (add `--quick` to skip lead/backing stems and balance for a single-render fast draft, or `--no-stems` to skip only the stems). It runs strict inspection, attempts a browser render, retries with the Node audio engine on failure, prints live per-stage progress, and runs independent analyses and 22.05 kHz masking stems concurrently while keeping `draft.wav` at 44.1 kHz. It prints the path to its private temporary directory. Exit codes are 0 for complete, 1 for failed inspection, 2 for failed rendering and 3 for rendered audio with incomplete analysis. It never installs dependencies. Use the individual commands below for follow-up.

Read `pause.txt` before `reveal.txt` when a return is detected. Review the reports, `spectrum.png` and `closeup.png`. Scores with separate lead and backing parts also produce two WAVs for the masking check. After edits, run `node tools/audition.mjs draft.mld --compare /path/to/previous/draft.wav` and inspect `diff.png`.

```sh
node tools/inspect.mjs pieces/01-two-floors.mld                       # scenes, warnings, first notes
node tools/render.mjs pieces/01-two-floors.mld /tmp/two-floors.wav     # the real instrument, headless
node tools/render.mjs pieces/01-two-floors.mld /tmp/lead.wav --mix lead --to 0:30
node tools/feel.mjs /tmp/two-floors.wav                                # breaths, color turns, held notes
node tools/follow.mjs pieces/01-two-floors.mld                         # the main melody, note by note, as it really sounded
node tools/photo.mjs /tmp/two-floors.wav /tmp/photo.png                # the frequency photo as a PNG
node tools/listen.mjs /tmp/two-floors.wav                              # which phrases come back, and when
```

Rendering drives the real instrument in headless Chrome, Chromium or Edge (set `CHROME_PATH` if it can't find one; it builds `melody-of-life.html` first when that is missing or out of date). On a computer without a browser, such as an AI agent's cloud sandbox, it runs the same engine in Node instead, on [node-web-audio-api](https://github.com/ircam-ismm/node-web-audio-api): `npm install --no-save node-web-audio-api` once, and no build is needed. The two sound the same apart from small differences on sharp attacks; `--engine chrome` or `--engine node` picks one. Chrome is driven over a pipe, so any Node 18 or newer works with it; in a container where its sandbox can't start, it retries without the sandbox. `--balance` renders once with each voice on its own channel and prints each voice's level per scene. The listening tools read only the audio, never the score.

## The player in Chinese

`src/i18n.js` holds the Chinese for the main path. To translate a new phrase, mark it with `data-i18n` in the HTML or `tr('…')` in the scripts, and add it to the `ZH` list. Anything you don't mark stays English. The prompt copied to an AI is always English, and people can tell their story in any language.

## Tested so far

Only tested on Omarchy so far, with Node.js 22.4 and 26. Windows, macOS, iPhone and Android haven't been tried yet. A report or a pull request is welcome. Please use a made-up score and keep personal stories out of reports.

## License

The [Train Me License](LICENSE.md): use it, change it, share it, sell it, and train on it. The recordings are CC0 (see [assets/README.md](assets/README.md)).
