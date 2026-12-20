# Playing and building Melody of Life

[Listen online](https://gg686-jkl.github.io/melody-of-life/) or open a local copy. A score is a plain text `.mld` file. You can write one yourself using the [composer’s guide](../LANGUAGE.md).

## On a phone

Open the [player](https://gg686-jkl.github.io/melody-of-life/) in your browser and tap **Listen**. No installation or local AI model is needed. If an in-app browser has trouble playing audio or copying text, open the link in your regular browser.

For your own piece, open [Make one from your story](https://gg686-jkl.github.io/melody-of-life/#compose). Tap **Copy prompt**, switch to your AI app and paste. Tell it your story. Copy the score it writes, return to the same tab and paste it into the box. Tap **Load score**, then **listen**. The language button switches the player between English and Chinese. The prompt itself is always English, and you can tell the story in any language.

## On a computer

Keep the agent and player side by side. Paste a score, open a `.mld` file or drop it into the player. While listening, press **E** to edit, **Ctrl + Enter** to play your edit and **Download** to save the text. Try **L** for the lead, **Shift + L** for the other parts. The **More** menu offers the same listening controls on touch screens.

## If your agent needs help

Try Agent mode. If it can’t open the link, tick **Include the whole guide** in the player and copy the prompt again. It includes all 22 instruments. Your AI provider receives what you paste into its chat. The player receives only what you put into the player.

One example for the end of the year is [What did your 2026 sound like?](https://gg686-jkl.github.io/melody-of-life/#2026). Your agent can suggest a moment from memories it already has. You choose whether to use it.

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
