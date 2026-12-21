**English** · [简体中文](../zh-CN/GUIDE.md)

# How to use Melody of Life

[Listen](https://gg686-jkl.github.io/melody-of-life/) with just your browser. To make your own melody, you also need an AI agent with a computer, in the cloud or your own. The agent composes the piece. The player turns its text into sound.

## Make your first piece

1. Open [Your story](https://gg686-jkl.github.io/melody-of-life/#compose). Write about a moment you remember, in any language. Include what led up to it and how it felt. You can leave the choice of instruments and tempo to the AI. [More ideas for a story](../story/README.md)
2. Choose **Copy prompt**. This copies your story and the instructions the AI needs. Switch to your AI agent, paste and send. Only include details you’re comfortable sharing with that service.
3. Look for a block of text that starts with `melody: 1`. That’s the score. Copy the whole block, return to the player and paste it under **Paste the score here**. Choose **Load score**, then **Listen**. If the AI gives you a file instead, choose **Open .mld file**, then **Listen**.

The player runs in your browser. It can’t see your chats or send your story to your AI. On a phone, switch between the browser and your agent’s app. On a computer, you can keep them side by side.

### Start with a year instead

Open [Your 2026](https://gg686-jkl.github.io/melody-of-life/#2026) and send the copied prompt to an AI agent that remembers your chats. It writes about your year and waits. Add anything it missed or say “Go ahead and compose.” Then follow step 3.

### After you listen

Open the **⋯** menu and choose **About this piece** to read the AI’s comments if it included any. On a keyboard, press **W** to mark a moment, **A** to replay it with the lead-in, or **?** for more controls.

Try telling the same AI, “At 0:42 I thought the piano was going to come back. Can I hear that version?” Ask for the whole revised score. Keep the original so you can listen to both.

## Common questions

**Which AI should I use?** An agent that can run commands on a computer. It can be in the cloud or on your own machine. Claude Code and Codex come in both forms. The computer matters because the agent uses it to play its draft, check it and fix it before you hear it. It needs Node.js 18 or newer, and Chrome, Chromium or Edge to make a recording.

**Can I use a plain chat?** Yes, but expect more misses. It can write a score, but it can’t hear what it wrote. Load the score, then tell it what you heard.

**What if my AI can’t open the guide?** In the player, expand **Read the prompt**, check **Include the whole guide**, then copy and send the prompt again.

**What if I only got an explanation or audio?** Ask “Please send the complete text score starting with `melody: 1` in one code block.” If it won’t load, send the error back to the AI and ask for a corrected score.

**Can I change the language?** Use the top-right button for English or Chinese. The instructions sent to your AI are in English. You can write in any language and choose the language for the composer’s comments next to **Copy prompt**.

## With an agent on your own computer

The copied prompt works here too. Or, with Claude Code, Codex, OpenCode or another agent, clone this repository, start the agent there and say

> Read LANGUAGE.md. Here’s my story … Write me a piece.

The agent writes a `.mld` file. It can check and render a draft with `node tools/audition.mjs draft.mld` ([instructions for agents](../AGENTS.md)). Drop the file onto the player to hear it.

## Offline playback

Download [melody-of-life.html](https://github.com/gg686-jkl/melody-of-life/releases/latest/download/melody-of-life.html) and open it in your browser. The player, five pieces and guide work offline. Your AI may still need a connection.

To build or host the player, see the [developer guide](../DEVELOPING.md).

We’ve tested on Omarchy (Linux) and simulated phone layouts. Reports from other systems are welcome. Please use made-up examples in public reports.
