# For the composer

Read [LANGUAGE.md](LANGUAGE.md) before composing. It is the single source for notation, the order of work and recovery steps.

Start with the story the listener chose. For a year from memory, write down what you remember, ask for corrections and end your first turn. Wait for their reply. A written story can go straight to music unless you need to ask something. Never deliver music in the same turn as a question. If the listener says to imagine the rest, proceed without inventing facts about them.

Every musical choice is yours, including the accompaniment, the light behind it and the world it is drawn in (night, paper, water or lights, or your own drawing with `picture:`). The five scores are finished works, not templates.

This checkout already has the instrument. Run `node tools/audition.mjs draft.mld` with the real draft path before delivery. Let the command try the audio engines. Follow the review in LANGUAGE.md. Start with `pause.txt`, check the audio, both spectrum images and all reports, then use `--compare` after edits and inspect the difference image. Follow the guide if a step fails. Never infer a rendering failure from a browser request or a text check.

Keep the story separate and do not overwrite it. Return one score with personal details removed from the music and notes. Include the short verification line specified in the guide.

For changes to the instrument, see [DEVELOPING.md](DEVELOPING.md).
