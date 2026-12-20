# More ways to use Melody of Life

## The website

Open [Make one from your story](https://gg686-jkl.github.io/melody-of-life/#compose). Copy the prompt, give it to any AI and tell it your story. Paste back the score it writes, press **Load score**, then **listen**. It works the same on a phone and a computer. The score is turned into sound in your browser, so nothing you paste leaves your device. Your AI provider does see what you tell it.

If your AI can’t open links, tick **Include the whole guide** and copy the prompt again. The language button at the top right switches the player to Chinese. The prompt stays English, and you can tell your story in any language.

Need an idea for a story? See [story/README.md](../story/README.md).

While a piece plays, press **?** for every key. The ones people use most: **W** keeps the moment you just heard, **A** plays it again, **S** stays in a passage, **E** opens the score so you can change it.

## With a coding agent

If you use Claude Code, Codex or another agent with a terminal, clone this repository and say:

> Read LANGUAGE.md. Here’s my story: … Write me a piece.

It writes a `.mld` file and can listen to its own draft first (see [AGENTS.md](../AGENTS.md)). Drop the file onto the website, or onto `melody-of-life.html` to play it offline.

## Offline

Download [melody-of-life.html](https://github.com/gg686-jkl/melody-of-life/releases/latest/download/melody-of-life.html). It holds the instrument, the four pieces and the guide in one file, and plays without a network.

## Build and test

You need Node.js 22.4 or newer. The website is served from `docs/`.

```sh
node tools/build.mjs            # melody-of-life.html
node tools/build.mjs --pages    # docs/index.html
node tools/test.mjs
node tools/test-ear.mjs
node tools/test-prompts.mjs
node tools/test-program.mjs
node tools/test-program.mjs --pages
```

To check a score by ear and eye:

```sh
node tools/inspect.mjs pieces/03-two-floors.mld
node tools/render.mjs pieces/03-two-floors.mld /tmp/excerpt.wav --to 0:20
node tools/feel.mjs /tmp/excerpt.wav
```

Rendering uses Chrome, Chromium or Edge (set `CHROME_PATH` if needed). For compressed audio, install FFmpeg and the FLAC tools.

## Tested so far

Omarchy (Arch Linux) in Chrome. Phone screens were simulated there. Windows, macOS, iOS and Android haven’t been tried yet. A report with your browser, system and a small made-up score helps a lot. Please keep personal stories out of reports.
