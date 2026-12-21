**English** · [简体中文](../zh-CN/RECORDINGS.md)

# Chamber recordings

`chamber.json` holds a selection of [VS Chamber Orchestra Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e), released under [CC0 1.0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE). Sam Gossner and Simon Dalzell recorded the instruments. Elan Hickler / Soundemote cut the samples. The upright piano is by Simon Dalzell of Ivy Audio.

Each bank maps root MIDI pitches to base64 Ogg Vorbis recordings at 32 kHz. The selected notes have been trimmed, high-pass filtered, level balanced and faded at the end. The upright uses dynamics 1 and 2. Bowed strings and flute use the quiet sustained takes, with non-vibrato double bass. The library is embedded at build time for offline playback.

`solo.json` uses the same CC0 source and revision. It adds the Solo Violin Arco Vib soft and forte takes and Solo Contrabass Pizz v1 rr1. Each violin entry includes the original pitch deviations in cents, sampled every 10 ms. Playback uses this contour to follow changes in bow expression. The recorded pitch is already in the audio, so the engine only applies the difference needed for the requested vibrato.

`orchestra.json` uses the same CC0 source and revision. It adds a pipe organ (quiet and full stops, recorded by Simon Dalzell of Ivy Audio), a French horn at two strengths, a suspended cymbal roll, crash cymbals and a bass drum. Every recording starts where the sound really begins, at a similar level.

`bows.json` uses the same CC0 source and revision. It adds short bow strokes: Solo Violin Spiccato and Pizzicato, and the spiccato takes of the violin, viola, cello and contrabass sections. Soft and loud takes and two different strokes are kept, so a fast run does not repeat one recording. Every recording begins where the bow bites and is levelled by its first fifth of a second.

No samples need to be downloaded to use the checked-in banks.
