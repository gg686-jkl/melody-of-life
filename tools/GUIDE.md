# Playing and building Melody of Life

[Listen online](https://gg686-jkl.github.io/melody-of-life/) or open a local copy. A score is a plain text `.mld` file. You can write one yourself using the [composer’s guide](../LANGUAGE.md).

## Play offline

With Node.js 22.4 or newer, run `node tools/build.mjs` from the repository root. Open `melody-of-life.html` in a browser. It contains all four scores, the guide and the instruments.

The online player loads two shared sample files. Both versions play scores locally. If a browser cannot decode a recording, the player can use a synthesized sound. Keep private scores outside the repository. Any story you give an AI is shared with that provider.

## Edit the instrument

Edit `src/` and rebuild. The Pages site serves `docs/` directly. The build checks the four scores against `tools/program.json` and never picks up another score automatically.

```sh
node tools/build.mjs
node tools/build.mjs --pages
node tools/test.mjs
node tools/test-ear.mjs
node tools/test-prompts.mjs
node tools/test-program.mjs
node tools/test-program.mjs --pages
```

## Check a score

```sh
node tools/inspect.mjs pieces/03-two-floors.mld
node tools/render.mjs pieces/03-two-floors.mld /tmp/excerpt.wav --to 0:20
node tools/feel.mjs /tmp/excerpt.wav
```

The optional renderer uses Chrome, Chromium or Edge. Set `CHROME_PATH` if needed. For compressed audio, install FFmpeg and the FLAC command-line tools.

For a bug report, include the browser, operating system, steps and a small invented example. Keep personal stories out of reports.
