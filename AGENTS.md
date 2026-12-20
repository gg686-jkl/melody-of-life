# Composing with Melody of Life

Start with the story the listener selects and LANGUAGE.md. Never scan the story folder for material. See [story/README.md](story/README.md) for the workflow. You have complete creative freedom over the melody, accompaniment, form, instruments and visual background. The four finished pieces are for listening. Write from scratch. If the listener hasn’t chosen a story, ask what they’d like to hear. Use only context the listener wants you to use. Leave personal details out of the title, voice and phrase names, scene labels, comments, margins, notes and story unless explicitly requested.

Return one plain-text .mld file. Keep work outside the public repository by default. Never add a listener’s piece to the public program automatically.

If you have the tools, run node tools/inspect.mjs on the file. Check how it sounds with tools/render.mjs and tools/feel.mjs. Use a temporary directory for recordings.

For changes to the instrument, follow the build and test steps in [tools/GUIDE.md](tools/GUIDE.md). Keep LANGUAGE.md and the interface in English. Only the prompt has English and Chinese versions. Edit the source, then rebuild both players.
