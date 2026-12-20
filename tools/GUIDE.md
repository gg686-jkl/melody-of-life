**English** · [简体中文](../zh-CN/GUIDE.md)

# More ways to use Melody of Life

## The website

Open [Hear your 2026](https://gg686-jkl.github.io/melody-of-life/#2026). Copy the prompt and send it to an AI that remembers you, in its agent mode if it has one. It first writes down what it remembers and waits for your reply. Correct it or fill in the gaps before it composes. Or choose **Your story** there ([straight there](https://gg686-jkl.github.io/melody-of-life/#compose)), write your story down in the box, and copy the prompt: it carries your story. Paste back the score it writes, press **Load score**, then **listen**. Afterwards, **about this piece** shows what the composer heard (or press **I**). Use it on a phone or a computer. The score is turned into sound in your browser, so nothing you paste leaves your device. Your AI provider does see what you tell it.

The prompt includes a [plain-text guide](https://gg686-jkl.github.io/melody-of-life/LANGUAGE.txt) and a backup link. If your AI can’t open links, open **Read the prompt**, tick **Include the whole guide** and copy the prompt again. You can write your story in any language, and choose the language the composer writes its notes in. The button at the top right switches the player between English and Chinese.

Use an agent when you can. An AI with a computer of its own can play its drafts, listen, look at the sound and fix what it hears, as many times as it needs, before it hands you the score. In a plain chat it writes blind, in one go.

Which agent, as of December 2026 (names change often):

- **On a computer**, an agent that works on your own machine is best: **Claude Code**, **Codex** or **OpenCode**, for example. It plays its drafts through your own Chrome, exactly as the player will, and nothing blocks its downloads. Give it the prompt, or clone this repository and work there (below). These agents usually don’t share your chat memory, so for **Your 2026** they ask about your year first.
- **On a phone**, hand it to a cloud agent: **ChatGPT Work**, **Claude Cowork** or **Gemini agent** (turned on as Task mode in some regions). They work on a computer in the cloud and use what the AI remembers about you. If one says it can’t reach GitHub or npm, turn on its network access in its settings, or let it write the piece in one go.

Need an idea for a story? See [story/README.md](../story/README.md).

While a piece plays, press **?** for every key. The ones people use most: **W** keeps the moment you just heard, **A** plays it again, **S** stays in a passage, **E** opens the score so you can change it.

## With a coding agent

If you use Claude Code, Codex, OpenCode or another agent on your computer, clone this repository, start it there and say:

> Read LANGUAGE.md. Here’s my story: … Write me a piece.

It writes a `.mld` file and can listen to its own draft first (see [AGENTS.md](../AGENTS.md)). Drop the file onto the website, or onto `melody-of-life.html` to play it offline.

## Offline

Download [melody-of-life.html](https://github.com/gg686-jkl/melody-of-life/releases/latest/download/melody-of-life.html). It holds the instrument, the four pieces and the guide in one file, and plays without a network.

## Run it yourself, or change it

Build it on your own computer, put your own copy online, or change the instrument: see [DEVELOPING.md](../DEVELOPING.md).

## Tested so far

Only tested on Omarchy so far. Windows, macOS, iPhone and Android haven’t been tried yet. If you try one, a short report with your system, your browser and a small made-up score helps a lot. Please keep personal stories out of reports.
